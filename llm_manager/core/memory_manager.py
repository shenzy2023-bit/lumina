import gc
import torch
import logging

logger = logging.getLogger(__name__)

class MemoryManager:
    @staticmethod
    def clean_memory():
        """
        Sistem RAM ve GPU VRAM belleklerini temizlemek için katı temizlik kurallarını uygular.
        Özellikle model geçişlerinde bellek sızıntısını önlemek için kullanılır.
        """
        logger.info("Bellek temizleme işlemi başlatılıyor...")
        
        # 1. Python Garbage Collector'u çalıştır (referansı kalmayan objeleri siler)
        collected = gc.collect()
        logger.debug(f"Garbage collector {collected} obje temizledi.")
        
        # 2. PyTorch GPU önbelleğini (cache) temizle
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            
            # 3. İsteğe bağlı olarak IPC (Inter-Process Communication) cache'i de temizlenebilir
            try:
                torch.cuda.ipc_collect()
            except Exception as e:
                logger.debug(f"IPC collect desteklenmiyor veya bir hata oluştu: {e}")
                
            allocated = torch.cuda.memory_allocated() / (1024 ** 3)
            reserved = torch.cuda.memory_reserved() / (1024 ** 3)
            logger.info(f"GPU Bellek Durumu -> Tahsis edilen: {allocated:.2f} GB, Ayrılan (Reserved): {reserved:.2f} GB")
        else:
            logger.info("CUDA (GPU) aktif değil, sadece RAM temizliği yapıldı.")
            
    @staticmethod
    def unload_model(model_ref, tokenizer_ref=None):
        """
        Verilen model ve tokenizer referanslarını siler ve belleği boşaltır.
        """
        if model_ref is not None:
            del model_ref
            
        if tokenizer_ref is not None:
            del tokenizer_ref
            
        MemoryManager.clean_memory()
