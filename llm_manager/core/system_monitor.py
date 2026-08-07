"""
System Stats Monitor
====================
Provides real-time CPU, RAM, GPU usage statistics.
Designed to be called by the /api/system/stats endpoint.
"""
import logging
import platform
from typing import Dict, Any, Optional

logger = logging.getLogger(__name__)


def get_system_stats() -> Dict[str, Any]:
    """Return current CPU, RAM and (optionally) GPU usage."""
    stats: Dict[str, Any] = {
        "platform": platform.system(),
        "cpu": _get_cpu_stats(),
        "ram": _get_ram_stats(),
        "gpu": _get_gpu_stats(),
    }
    return stats


def _get_cpu_stats() -> Dict[str, Any]:
    try:
        import psutil
        return {
            "percent": psutil.cpu_percent(interval=0.1),
            "cores_physical": psutil.cpu_count(logical=False),
            "cores_logical": psutil.cpu_count(logical=True),
            "freq_mhz": round(psutil.cpu_freq().current) if psutil.cpu_freq() else None,
        }
    except Exception as e:
        logger.debug(f"CPU stats hatası: {e}")
        return {"percent": 0, "cores_physical": 0, "cores_logical": 0, "freq_mhz": None}


def _get_ram_stats() -> Dict[str, Any]:
    try:
        import psutil
        vm = psutil.virtual_memory()
        return {
            "total_gb": round(vm.total / (1024 ** 3), 2),
            "used_gb": round(vm.used / (1024 ** 3), 2),
            "available_gb": round(vm.available / (1024 ** 3), 2),
            "percent": vm.percent,
        }
    except Exception as e:
        logger.debug(f"RAM stats hatası: {e}")
        return {"total_gb": 0, "used_gb": 0, "available_gb": 0, "percent": 0}


def _get_gpu_stats() -> Optional[Dict[str, Any]]:
    """Try nvidia-smi first, then torch.cuda, then AMD."""
    # 1. PyTorch CUDA
    try:
        import torch
        if torch.cuda.is_available():
            device = torch.cuda.current_device()
            props = torch.cuda.get_device_properties(device)
            total = props.total_memory / (1024 ** 3)
            allocated = torch.cuda.memory_allocated(device) / (1024 ** 3)
            reserved = torch.cuda.memory_reserved(device) / (1024 ** 3)
            return {
                "available": True,
                "name": props.name,
                "total_vram_gb": round(total, 2),
                "used_vram_gb": round(allocated, 2),
                "reserved_vram_gb": round(reserved, 2),
                "percent": round((allocated / total) * 100, 1) if total > 0 else 0,
                "backend": "cuda",
            }
    except Exception:
        pass

    # 2. pynvml (nvidia-smi wrapper)
    try:
        import pynvml  # type: ignore
        pynvml.nvmlInit()
        handle = pynvml.nvmlDeviceGetHandleByIndex(0)
        mem = pynvml.nvmlDeviceGetMemoryInfo(handle)
        name = pynvml.nvmlDeviceGetName(handle)
        if isinstance(name, bytes):
            name = name.decode()
        total = mem.total / (1024 ** 3)
        used = mem.used / (1024 ** 3)
        return {
            "available": True,
            "name": name,
            "total_vram_gb": round(total, 2),
            "used_vram_gb": round(used, 2),
            "percent": round((used / total) * 100, 1) if total > 0 else 0,
            "backend": "pynvml",
        }
    except Exception:
        pass

    return {"available": False}
