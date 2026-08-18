"""Runtime discovery and metadata for the models Lumina can actually use."""
import logging
import os
from typing import Any, Dict, List

import requests

from llm_manager.config import Config

logger = logging.getLogger(__name__)


class ModelRegistry:
    """Discover configured cloud providers and a local Ollama server.

    The registry deliberately avoids presenting old hard-coded provider catalogues.
    A provider outage leaves the other providers available instead of preventing the
    application from starting.
    """

    def __init__(self, models_dir: str | None = None):
        self.models_dir = models_dir or Config.MODELS_DIR
        self.models: Dict[str, Dict[str, Any]] = {}

    def _register(self, name: str, engine: str, **extra: Any) -> None:
        self.models[name] = {
            "path": "cloud" if engine != "ollama" else os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434"),
            "size_gb": 0.0,
            "recommended_engine": engine,
            "type": "local" if engine == "ollama" else "cloud",
            **extra,
        }

    def _discover_ollama(self) -> None:
        host = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
        try:
            response = requests.get(f"{host}/api/tags", timeout=3)
            response.raise_for_status()
            for model in response.json().get("models", []):
                name = model.get("name")
                if name:
                    self._register(f"ollama/{name}", "ollama", path=host, size_gb=round(model.get("size", 0) / 1024**3, 2))
        except requests.RequestException as exc:
            logger.info("Ollama model discovery unavailable: %s", exc)

    def _discover_gemini(self) -> None:
        if not Config.GEMINI_API_KEY:
            return
        try:
            from google import genai

            client = genai.Client(api_key=Config.GEMINI_API_KEY.split(",")[0].strip())
            for model in client.models.list():
                name = getattr(model, "name", "").removeprefix("models/")
                actions = set(getattr(model, "supported_actions", None) or getattr(model, "supported_generation_methods", None) or [])
                if name and (not actions or {"generateContent", "generate_content"} & actions):
                    self._register(f"gemini/{name}", "gemini")
        except Exception as exc:
            logger.warning("Gemini model discovery failed: %s", exc)

    def _discover_groq(self) -> None:
        if not Config.GROQ_API_KEY:
            return
        try:
            from groq import Groq

            for model in Groq(api_key=Config.GROQ_API_KEY).models.list().data:
                name = getattr(model, "id", None)
                if name:
                    self._register(f"groq/{name}", "groq")
        except Exception as exc:
            logger.warning("Groq model discovery failed: %s", exc)

    def _discover_anthropic(self) -> None:
        if not Config.ANTHROPIC_API_KEY:
            return
        # Anthropic does not expose a public models-list endpoint. Keep only current
        # Claude 4 family defaults; deployments can use OpenRouter for other models.
        for name in ("claude-sonnet-4-20250514", "claude-opus-4-1-20250805", "claude-haiku-3-5-20241022"):
            self._register(f"anthropic/{name}", "anthropic")

    def _discover_openrouter(self) -> None:
        if not Config.OPENROUTER_API_KEY:
            return
        try:
            response = requests.get("https://openrouter.ai/api/v1/models", timeout=10)
            response.raise_for_status()
            for model in response.json().get("data", []):
                name = model.get("id")
                if name:
                    pricing = model.get("pricing", {})
                    self._register(
                        f"openrouter/{name}",
                        "openrouter",
                        is_free=pricing.get("prompt") == "0" and pricing.get("completion") == "0",
                    )
        except requests.RequestException as exc:
            logger.warning("OpenRouter model discovery failed: %s", exc)

    def scan_models(self) -> None:
        self.models.clear()
        self._discover_ollama()
        self._discover_gemini()
        self._discover_groq()
        self._discover_anthropic()
        self._discover_openrouter()
        logger.info("Discovered %d usable models.", len(self.models))

    def merge_free_catalog(
        self,
        catalog: "FreeLLMCatalog",
        *,
        allowed_engines: set[str] | None = None,
    ) -> int:
        """Add validated free catalog records without replacing existing models."""
        added = 0
        for record in catalog.model_records():
            name = record.get("name")
            engine = record.get("recommended_engine")
            if allowed_engines is not None and engine not in allowed_engines:
                continue
            if not name:
                continue
            if name in self.models:
                self.models[name].update(
                    {
                        key: record[key]
                        for key in (
                            "is_free",
                            "catalog_validated",
                            "catalog_source",
                            "provider_base_url",
                            "auth_type",
                            "engine_display",
                        )
                        if key in record
                    }
                )
                continue
            self.models[name] = dict(record)
            added += 1
        return added

    def merge_free_catalog_file(
        self,
        path: str,
        *,
        enabled: bool = False,
        allowed_engines: set[str] | None = None,
    ) -> int:
        """Merge a local validated catalog only when the feature flag is enabled."""
        if not enabled or not path:
            return 0
        try:
            from llm_manager.core.free_llm_catalog import FreeLLMCatalog

            return self.merge_free_catalog(
                FreeLLMCatalog.from_json_file(path),
                allowed_engines=allowed_engines,
            )
        except (OSError, ValueError) as exc:
            logger.warning("FreeLLM catalog could not be loaded: %s", exc)
            return 0

    def refresh_models(
        self,
        catalog_path: str = "",
        *,
        catalog_enabled: bool = False,
        allowed_engines: set[str] | None = None,
    ) -> int:
        """Rescan providers and reapply the opt-in validated catalog."""
        self.scan_models()
        return self.merge_free_catalog_file(
            catalog_path,
            enabled=catalog_enabled,
            allowed_engines=allowed_engines,
        )

    def list_models(self) -> List[Dict[str, Any]]:
        if not self.models:
            self.scan_models()
        return [{"name": name, **info} for name, info in sorted(self.models.items())]

    def get_model_info(self, model_name: str) -> Dict[str, Any] | None:
        if not self.models:
            self.scan_models()
        return self.models.get(model_name)
