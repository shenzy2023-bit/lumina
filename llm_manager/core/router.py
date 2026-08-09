import logging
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
    Stateless Router for Lumina Cloud.
    It creates engine instances dynamically without locking or caching a single active_engine,
    allowing infinite concurrent requests.
    """
    
    def __init__(self, registry: ModelRegistry):
        self.registry = registry
        
    def get_engine(self, target_model_name: str) -> BaseEngine:
        """
        Retrieves the model info from the registry and instantiates an engine for it on the fly.
        """
        model_info = self.registry.get_model_info(target_model_name)
        if not model_info:
            raise ValueError(f"Model bulunamadı: {target_model_name}. Lütfen kayıtlı modelleri kontrol edin.")
            
        engine_type = model_info["recommended_engine"]
        model_path = model_info["path"]
        
        if engine_type == "gemini":
            engine = GeminiEngine(target_model_name, model_path)
        elif engine_type == "groq":
            engine = GroqEngine(target_model_name, model_path)
        elif engine_type == "anthropic":
            engine = AnthropicEngine(target_model_name, model_path)
        elif engine_type == "openrouter":
            engine = OpenRouterEngine(target_model_name, model_path)
        elif engine_type == "ollama":
            engine = OllamaEngine(target_model_name, model_path)
        else:
            raise ValueError(f"Bilinmeyen motor tipi: {engine_type}")
            
        # Modeli başlat (Cloud motorlarında anlıktır)
        engine.load_model()
        return engine
        
    def generate(self, messages: list, model_name: str, max_new_tokens: int = 256, **kwargs) -> str:
        """
        İstemi ilgili modele yönlendirerek metin üretir. Artık Lock kullanmıyor!
        """
        logger.info(f"Yönlendirme isteği alındı: Model='{model_name}'")
        engine = self.get_engine(model_name)
        return engine.generate(messages, max_new_tokens=max_new_tokens, **kwargs)

    def unload_active(self):
        """
        Bulut mimarisinde kullanılmaz, geriye dönük uyumluluk için bırakıldı.
        """
        pass
