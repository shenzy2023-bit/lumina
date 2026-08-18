"""Validated metadata adapter for the awesome-freellm-apis catalog."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable


@dataclass(frozen=True)
class FreeProviderConfig:
    engine: str
    display_name: str
    base_url: str
    auth_type: str


SUPPORTED_PROVIDERS: dict[str, FreeProviderConfig] = {
    "gemini": FreeProviderConfig(
        engine="gemini",
        display_name="Gemini",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
        auth_type="api_key",
    ),
    "groq": FreeProviderConfig(
        engine="groq",
        display_name="Groq",
        base_url="https://api.groq.com/openai/v1",
        auth_type="bearer",
    ),
    "openrouter": FreeProviderConfig(
        engine="openrouter",
        display_name="OpenRouter",
        base_url="https://openrouter.ai/api/v1",
        auth_type="bearer",
    ),
}

_PROVIDER_ALIASES = {
    "gemini": "gemini",
    "google": "gemini",
    "google gemini": "gemini",
    "groq": "groq",
    "openrouter": "openrouter",
}
_RETIRED_PROVIDERS = {"github models", "github"}


def _as_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "on"}
    return bool(value)


def _model_name(engine: str, raw_name: str) -> str:
    name = raw_name.strip()
    prefix = f"{engine}/"
    return name if name.startswith(prefix) else f"{prefix}{name}"


class FreeLLMCatalog:
    """Turn untrusted catalog metadata into Lumina cloud model records."""

    def __init__(self, records: Iterable[dict[str, Any]] = ()) -> None:
        self._records = list(records)

    @classmethod
    def from_records(cls, records: Iterable[dict[str, Any]]) -> "FreeLLMCatalog":
        return cls(records)

    @classmethod
    def from_json_file(cls, path: str | Path) -> "FreeLLMCatalog":
        payload = json.loads(Path(path).read_text(encoding="utf-8"))
        if isinstance(payload, dict):
            records = payload.get("records", payload.get("models", []))
        else:
            records = payload
        if not isinstance(records, list):
            raise ValueError("FreeLLM katalogı records/models listesi içermelidir.")
        return cls(record for record in records if isinstance(record, dict))

    @staticmethod
    def _provider_key(raw_provider: Any) -> str:
        provider = str(raw_provider or "").strip().lower()
        return _PROVIDER_ALIASES.get(provider, provider)

    def model_records(self) -> list[dict[str, Any]]:
        validated: list[dict[str, Any]] = []
        seen_names: set[str] = set()

        for raw in self._records:
            provider_key = self._provider_key(raw.get("provider"))
            config = SUPPORTED_PROVIDERS.get(provider_key)
            if config is None or provider_key in _RETIRED_PROVIDERS:
                continue
            if not _as_bool(raw.get("verified", raw.get("is_verified", False))):
                continue
            if not _as_bool(raw.get("is_free", raw.get("free", False))):
                continue
            if _as_bool(raw.get("retired", False)):
                continue

            raw_name = str(raw.get("model_id") or raw.get("name") or "").strip()
            if not raw_name:
                continue
            name = _model_name(config.engine, raw_name)
            if name in seen_names:
                continue
            seen_names.add(name)

            validated.append(
                {
                    "name": name,
                    "path": "cloud",
                    "size_gb": 0.0,
                    "recommended_engine": config.engine,
                    "type": "cloud",
                    "engine_display": config.display_name,
                    "is_free": True,
                    "catalog_validated": True,
                    "catalog_source": "awesome-freellm-apis",
                    "provider_base_url": config.base_url,
                    "auth_type": config.auth_type,
                }
            )

        return validated
