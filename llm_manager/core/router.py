import logging
from typing import TYPE_CHECKING

from llm_manager.core.free_llm_policy import FreeLLMRouterPolicy, FreeModelCandidate
from llm_manager.core.model_registry import ModelRegistry
from llm_manager.engines.base_engine import BaseEngine

if TYPE_CHECKING:
    from llm_manager.engines.anthropic_engine import AnthropicEngine
    from llm_manager.engines.gemini_engine import GeminiEngine
    from llm_manager.engines.groq_engine import GroqEngine
    from llm_manager.engines.ollama_engine import OllamaEngine
    from llm_manager.engines.openrouter_engine import OpenRouterEngine

logger = logging.getLogger(__name__)


class Router:
    """Stateless model router that loads only the requested provider adapter."""

    def __init__(self, registry: ModelRegistry):
        self.registry = registry

    def get_engine(self, target_model_name: str) -> BaseEngine:
        """Instantiate the adapter for a registered model on demand."""
        model_info = self.registry.get_model_info(target_model_name)
        if not model_info:
            raise ValueError(
                f"Model bulunamadı: {target_model_name}. Lütfen kayıtlı modelleri kontrol edin."
            )

        engine_type = model_info["recommended_engine"]
        model_path = model_info["path"]

        if engine_type == "gemini":
            from llm_manager.engines.gemini_engine import GeminiEngine

            engine = GeminiEngine(target_model_name, model_path)
        elif engine_type == "groq":
            from llm_manager.engines.groq_engine import GroqEngine

            engine = GroqEngine(target_model_name, model_path)
        elif engine_type == "anthropic":
            from llm_manager.engines.anthropic_engine import AnthropicEngine

            engine = AnthropicEngine(target_model_name, model_path)
        elif engine_type == "openrouter":
            from llm_manager.engines.openrouter_engine import OpenRouterEngine

            engine = OpenRouterEngine(target_model_name, model_path)
        elif engine_type == "ollama":
            from llm_manager.engines.ollama_engine import OllamaEngine

            engine = OllamaEngine(target_model_name, model_path)
        else:
            raise ValueError(f"Bilinmeyen motor tipi: {engine_type}")

        engine.load_model()
        return engine

    def resolve_model_name(self, target_model_name: str, routing_profile: str = "user_selected") -> str:
        """Resolve a model only for an explicit, backward-compatible routing profile."""
        if routing_profile != "free_only":
            return target_model_name

        candidates = []
        for name, info in self.registry.models.items():
            engine = str(info.get("recommended_engine", ""))
            if not engine:
                continue
            candidates.append(
                FreeModelCandidate(
                    name=name,
                    provider=engine,
                    engine=engine,
                    is_free=bool(info.get("is_free", False)) and bool(info.get("catalog_validated", False)),
                    healthy=info.get("health", "healthy") not in {"unhealthy", "offline"},
                    latency_ms=info.get("latency_ms"),
                    retired=bool(info.get("retired", False)),
                )
            )

        current_info = self.registry.models.get(target_model_name, {})
        current_model = target_model_name if current_info.get("is_free") else None
        selected = FreeLLMRouterPolicy(enabled=True).choose(
            candidates,
            current_model=current_model,
        )
        return selected.name if selected else target_model_name

    def generate(
        self, messages: list, model_name: str, max_new_tokens: int = 256, **kwargs
    ) -> str:
        """Route a request without keeping any provider engine resident."""
        logger.info("Yönlendirme isteği alındı: Model='%s'", model_name)
        engine = self.get_engine(model_name)
        return engine.generate(messages, max_new_tokens=max_new_tokens, **kwargs)

    def unload_active(self):
        """Retained for backward compatibility with the stateless cloud router."""
        pass
