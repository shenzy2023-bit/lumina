"""Per-user Luminauto settings (approval policy, tool allowlist, budgets)."""

from __future__ import annotations

import json
import os
import threading
from typing import Any, Dict, Optional

_DEFAULT_SETTINGS: Dict[str, Any] = {
    "auto_approve": True,
    "disabled_tools": [],
    "max_steps": 12,
    "temperature": 0.4,
    "approval_timeout": 300,
}


def _settings_path() -> str:
    base = os.path.dirname(__file__)
    if not os.access(base, os.W_OK):
        return os.path.join("/tmp", "luminauto_settings.json")
    return os.path.join(base, "luminauto_settings.json")


class AgentSettingsStore:
    """JSON-file backed settings store with a ``/tmp`` fallback for serverless."""

    _instance: Optional["AgentSettingsStore"] = None

    def __init__(self, path: Optional[str] = None) -> None:
        self._path = path or _settings_path()
        self._lock = threading.Lock()

    @classmethod
    def get_instance(cls) -> "AgentSettingsStore":
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def _read_all(self) -> Dict[str, Dict[str, Any]]:
        if os.path.exists(self._path):
            try:
                with open(self._path, "r", encoding="utf-8") as handle:
                    data = json.load(handle)
                if isinstance(data, dict):
                    return data
            except Exception:
                return {}
        return {}

    def _write_all(self, data: Dict[str, Dict[str, Any]]) -> None:
        try:
            with open(self._path, "w", encoding="utf-8") as handle:
                json.dump(data, handle, ensure_ascii=False, indent=2)
        except Exception:
            # Best-effort persistence; in-memory defaults still apply.
            pass

    def get(self, user_id: str) -> Dict[str, Any]:
        user_id = user_id or "default_user"
        with self._lock:
            stored = self._read_all().get(user_id, {})
        merged = dict(_DEFAULT_SETTINGS)
        merged.update({k: v for k, v in stored.items() if k in _DEFAULT_SETTINGS})
        # sanitise
        merged["disabled_tools"] = [str(t) for t in merged.get("disabled_tools", []) if t]
        try:
            merged["max_steps"] = max(1, min(int(merged.get("max_steps", 12)), 25))
        except (TypeError, ValueError):
            merged["max_steps"] = _DEFAULT_SETTINGS["max_steps"]
        try:
            merged["approval_timeout"] = max(0.0, float(merged.get("approval_timeout", 300)))
        except (TypeError, ValueError):
            merged["approval_timeout"] = _DEFAULT_SETTINGS["approval_timeout"]
        return merged

    def update(self, user_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
        user_id = user_id or "default_user"
        with self._lock:
            data = self._read_all()
            current = dict(_DEFAULT_SETTINGS)
            current.update({k: v for k, v in data.get(user_id, {}).items() if k in _DEFAULT_SETTINGS})
            for key, value in (patch or {}).items():
                if key in _DEFAULT_SETTINGS:
                    current[key] = value
            data[user_id] = current
            self._write_all(data)
        return self.get(user_id)

    def is_tool_allowed(self, user_id: str, tool_name: str) -> bool:
        return tool_name not in self.get(user_id).get("disabled_tools", [])
