import os
import json

SETTINGS_FILE = os.path.join(os.path.dirname(os.path.dirname(__file__)), "settings.json")

class Config:
    # Varsayılan değerler
    MODELS_DIR = r"C:\ollama_models"
    AIRLLM_THRESHOLD_GB = 9.0
    GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
    BROWSER_USE_GEMINI_API_KEY = os.getenv("BROWSER_USE_GEMINI_API_KEY", "")
    BROWSER_USE_CLOUD_API_KEY = os.getenv("BROWSER_USE_CLOUD_API_KEY", "")
    GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
    ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
    OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
    FREE_LLM_CATALOG_ENABLED = os.getenv("LUMINA_FREE_LLM_CATALOG_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}
    FREE_LLM_CATALOG_PATH = os.getenv("LUMINA_FREE_LLM_CATALOG_PATH", "").strip()
    FREE_LLM_DEFAULT_PROFILE = os.getenv("LUMINA_FREE_LLM_DEFAULT_PROFILE", "user_selected").strip().lower()
    EXACT_CACHE_ENABLED = os.getenv("LUMINA_EXACT_CACHE_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}
    EXACT_CACHE_TTL_SECONDS = max(0, int(os.getenv("LUMINA_EXACT_CACHE_TTL_SECONDS", "300")))
    EXACT_CACHE_MAX_ENTRIES = max(1, int(os.getenv("LUMINA_EXACT_CACHE_MAX_ENTRIES", "256")))

    @classmethod
    def configured_free_llm_engines(cls) -> set[str]:
        """Return free-cloud engines that have at least one configured key."""
        provider_keys = {
            "gemini": cls.GEMINI_API_KEY,
            "groq": cls.GROQ_API_KEY,
            "openrouter": cls.OPENROUTER_API_KEY,
        }
        return {engine for engine, keys in provider_keys.items() if keys and keys.strip()}

    @classmethod
    def load_settings(cls):
        if os.path.exists(SETTINGS_FILE):
            try:
                with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    cls.MODELS_DIR = data.get("models_dir", cls.MODELS_DIR)
                    cls.AIRLLM_THRESHOLD_GB = data.get("airllm_threshold", cls.AIRLLM_THRESHOLD_GB)
                    cls.GEMINI_API_KEY = data.get("gemini_api_key", cls.GEMINI_API_KEY)
                    cls.BROWSER_USE_GEMINI_API_KEY = data.get("browser_use_gemini_api_key", cls.BROWSER_USE_GEMINI_API_KEY)
                    cls.BROWSER_USE_CLOUD_API_KEY = data.get("browser_use_cloud_api_key", cls.BROWSER_USE_CLOUD_API_KEY)
                    cls.GROQ_API_KEY = data.get("groq_api_key", cls.GROQ_API_KEY)
                    cls.ANTHROPIC_API_KEY = data.get("anthropic_api_key", cls.ANTHROPIC_API_KEY)
                    cls.OPENROUTER_API_KEY = data.get("openrouter_api_key", cls.OPENROUTER_API_KEY)
            except Exception as e:
                import logging
                logging.getLogger(__name__).error(f"Ayarlar yuklenemedi: {e}")
        
        # Initialize API Key Pools
        from llm_manager.core.api_key_manager import ApiKeyManager
        manager = ApiKeyManager.get_instance()
        
        def parse_keys(key_string):
            return [k.strip() for k in key_string.split(",") if k.strip()]
            
        manager.initialize_provider("gemini", parse_keys(cls.GEMINI_API_KEY))
        manager.initialize_provider("groq", parse_keys(cls.GROQ_API_KEY))
        manager.initialize_provider("anthropic", parse_keys(cls.ANTHROPIC_API_KEY))
        manager.initialize_provider("openrouter", parse_keys(cls.OPENROUTER_API_KEY))

    @classmethod
    def save_settings(cls):
        data = {
            "models_dir": cls.MODELS_DIR,
            "airllm_threshold": cls.AIRLLM_THRESHOLD_GB,
            "gemini_api_key": cls.GEMINI_API_KEY,
            "browser_use_gemini_api_key": cls.BROWSER_USE_GEMINI_API_KEY,
            "browser_use_cloud_api_key": cls.BROWSER_USE_CLOUD_API_KEY,
            "groq_api_key": cls.GROQ_API_KEY,
            "anthropic_api_key": cls.ANTHROPIC_API_KEY,
            "openrouter_api_key": cls.OPENROUTER_API_KEY
        }
        try:
            with open(SETTINGS_FILE, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=4)
        except Exception as e:
            import logging
            logging.getLogger(__name__).error(f"Ayarlar kaydedilemedi: {e}")
            
    @classmethod
    def set_models_dir(cls, path: str):
        cls.MODELS_DIR = path
        cls.save_settings()
        
    @classmethod
    def set_airllm_threshold(cls, threshold: float):
        cls.AIRLLM_THRESHOLD_GB = threshold
        cls.save_settings()

    @classmethod
    def set_gemini_api_key(cls, key: str):
        cls.GEMINI_API_KEY = key
        cls.save_settings()

    @classmethod
    def set_browser_use_gemini_api_key(cls, key: str):
        cls.BROWSER_USE_GEMINI_API_KEY = key
        cls.save_settings()

    @classmethod
    def set_browser_use_cloud_api_key(cls, key: str):
        cls.BROWSER_USE_CLOUD_API_KEY = key
        cls.save_settings()
        
    @classmethod
    def set_groq_api_key(cls, key: str):
        cls.GROQ_API_KEY = key
        cls.save_settings()

    @classmethod
    def set_anthropic_api_key(cls, key: str):
        cls.ANTHROPIC_API_KEY = key
        cls.save_settings()

    @classmethod
    def set_openrouter_api_key(cls, key: str):
        cls.OPENROUTER_API_KEY = key
        cls.save_settings()

Config.load_settings()
