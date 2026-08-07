import logging
import threading
from typing import Optional
from llm_manager.core.model_registry import ModelRegistry
from llm_manager.engines.base_engine import BaseEngine

from llm_manager.engines.gemini_engine import GeminiEngine
from llm_manager.engines.groq_engine import GroqEngine
from llm_manager.engines.anthropic_engine import AnthropicEngine
from llm_manager.engines.openrouter_engine import OpenRouterEngine
from llm_manager.engines.ollama_engine import OllamaEngine

logger = logging.getLogger(__name__)

class Router:
    """
    Kullanıcı isteklerini ilgili modellere yönlendirir.
    Aktif modeli takip eder ve gerekirse bellek değiştirme (load/unload) işlemlerini yönetir.
    """
    
    def __init__(self, registry: ModelRegistry):
        self.registry = registry
        self.active_model_name: Optional[str] = None
        self.active_engine: Optional[BaseEngine] = None
        self._lock = threading.Lock()
        
    def _switch_model(self, target_model_name: str) -> None:
        """
        Eğer istenen model aktif değilse, aktif olanı bellekten siler ve yenisini yükler.
        """
        if self.active_model_name == target_model_name:
            logger.debug(f"Model zaten yüklü: {target_model_name}")
            return
            
        model_info = self.registry.get_model_info(target_model_name)
        if not model_info:
            raise ValueError(f"Model bulunamadı: {target_model_name}. Lütfen kayıtlı modelleri kontrol edin.")
            
        # Mevcut modeli boşalt
        if self.active_engine is not None:
            logger.info(f"Mevcut model boşaltılıyor: {self.active_model_name}")
            try:
                self.active_engine.unload()
            finally:
                self.active_engine = None
                self.active_model_name = None
            
        # Yeni modelin motorunu seç
        engine_type = model_info["recommended_engine"]
        model_path = model_info["path"]
        
        if engine_type == "gemini":
            logger.info("Gemini modeli algılandı, GeminiEngine kullanılıyor.")
            self.active_engine = GeminiEngine(target_model_name, model_info["path"])
        elif engine_type == "groq":
            logger.info("Groq modeli algılandı, GroqEngine kullanılıyor.")
            self.active_engine = GroqEngine(target_model_name, model_info["path"])
        elif engine_type == "anthropic":
            logger.info("Anthropic modeli algılandı, AnthropicEngine kullanılıyor.")
            self.active_engine = AnthropicEngine(target_model_name, model_info["path"])
        elif engine_type == "openrouter":
            logger.info("OpenRouter modeli algılandı, OpenRouterEngine kullanılıyor.")
            self.active_engine = OpenRouterEngine(target_model_name, model_info["path"])
        elif engine_type == "ollama":
            logger.info("Ollama modeli algılandı, OllamaEngine kullanılıyor.")
            self.active_engine = OllamaEngine(target_model_name, model_path)
        else:
            raise ValueError(f"Bilinmeyen motor tipi: {engine_type}")
            
        # Modeli yükle
        self.active_engine.load_model()
        self.active_model_name = target_model_name
        
    def generate(self, messages: list, model_name: str, max_new_tokens: int = 256, **kwargs) -> str:
        """
        İstemi ilgili modele yönlendirerek metin üretir. Thread-safe'tir.
        """
        with self._lock:
            logger.info(f"Yönlendirme isteği alındı: Model='{model_name}'")
            
            # Modeli ayarla (gerekirse yükle/değiştir)
            self._switch_model(model_name)
            
            try:
                # Üretimi yap
                return self.active_engine.generate(messages, max_new_tokens=max_new_tokens, **kwargs)
            except RuntimeError:
                # Do not silently switch providers. A hidden fallback can leak user
                # prompts to a different vendor and historically targeted shut-down models.
                raise
        
    def unload_active(self):
        """
        Zorunlu bir durumda aktif modeli tamamen bellekten temizler.
        """
        if self.active_engine:
            self.active_engine.unload()
            self.active_engine = None
            self.active_model_name = None
