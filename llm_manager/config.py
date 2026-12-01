import os
import json

def _settings_path():
    base = os.path.dirname(os.path.dirname(__file__))
    if not os.access(base, os.W_OK):
        return os.path.join("/tmp", "settings.json")
    return os.path.join(base, "settings.json")

SETTINGS_FILE = _settings_path()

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

    # SECURITY: sırlar diske yazılmaz. Yalnızca ortam değişkenleri (veya bir sır
    # yöneticisi) kaynak kabul edilir; settings.json sadece sır olmayan tercihleri
    # tutar.
    SECRET_FIELDS = (
        "gemini_api_key",
        "browser_use_gemini_api_key",
        "browser_use_cloud_api_key",
        "groq_api_key",
        "anthropic_api_key",
        "openrouter_api_key",
    )

    @classmethod
    def _purge_legacy_secrets(cls, data: dict) -> bool:
        """Eski sürümlerin diske yazdığı anahtarları temizler."""
        if not any(field in data for field in cls.SECRET_FIELDS):
            return False
        for field in cls.SECRET_FIELDS:
            data.pop(field, None)
        try:
            with open(SETTINGS_FILE, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=4)
            import logging
            logging.getLogger(__name__).warning(
                "settings.json içinde düz metin API anahtarı bulundu ve temizlendi. "
                "Anahtarları .env üzerinden tanımlayın."
            )
        except OSError:
            pass
        return True

    @classmethod
    def load_settings(cls):
        if os.path.exists(SETTINGS_FILE):
            try:
                with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    cls.MODELS_DIR = data.get("models_dir", cls.MODELS_DIR)
                    cls.AIRLLM_THRESHOLD_GB = data.get("airllm_threshold", cls.AIRLLM_THRESHOLD_GB)
                    cls._purge_legacy_secrets(data)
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
        # Sırlar bilinçli olarak burada yok: yalnızca sır olmayan tercihler
        # kalıcılaştırılır.
        data = {
            "models_dir": cls.MODELS_DIR,
            "airllm_threshold": cls.AIRLLM_THRESHOLD_GB,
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
