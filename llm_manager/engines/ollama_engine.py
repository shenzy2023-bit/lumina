import logging
from typing import Any

import requests

from llm_manager.engines.base_engine import BaseEngine

logger = logging.getLogger(__name__)


class OllamaEngine(BaseEngine):
    """Stateless Ollama chat adapter for models discovered from /api/tags."""

    def __init__(self, model_name: str, model_path: str):
        super().__init__(model_path)
        self.model_id = model_name.removeprefix("ollama/")
        self.base_url = model_path.rstrip("/")

    def load_model(self) -> None:
        logger.info("Ollama selected: %s", self.model_id)

    def generate(self, messages: list, max_new_tokens: int = 256, **kwargs: Any) -> str:
        payload = {
            "model": self.model_id,
            "messages": messages,
            "stream": False,
            "options": {"num_predict": max_new_tokens, "temperature": kwargs.get("temperature", 0.7)},
        }
        try:
            response = requests.post(f"{self.base_url}/api/chat", json=payload, timeout=300)
            response.raise_for_status()
            return response.json().get("message", {}).get("content", "")
        except requests.RequestException as exc:
            raise RuntimeError(f"Ollama generation failed: {exc}") from exc

    def unload(self) -> None:
        logger.info("Ollama released: %s", self.model_id)
