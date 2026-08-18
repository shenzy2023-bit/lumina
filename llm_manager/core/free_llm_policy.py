"""Feature-flagged selection policy for validated free cloud models."""

from dataclasses import dataclass
from typing import Iterable


KNOWN_ROUTING_PROFILES = {"user_selected", "free_only", "fast", "balanced", "quality"}


def normalize_routing_profile(profile: str | None, default: str = "user_selected") -> str:
    fallback = default.strip().lower() if default else "user_selected"
    if fallback not in KNOWN_ROUTING_PROFILES:
        fallback = "user_selected"
    candidate = profile.strip().lower() if isinstance(profile, str) and profile.strip() else fallback
    return candidate if candidate in KNOWN_ROUTING_PROFILES else fallback


def routing_metadata(requested_model: str, effective_model: str, profile: str) -> dict[str, object]:
    return {
        "routing_profile": profile,
        "requested_model": requested_model,
        "effective_model": effective_model,
        "model_rerouted": requested_model != effective_model,
    }


@dataclass(frozen=True)
class FreeModelCandidate:
    """Metadata needed to select a free model without making a provider call."""

    name: str
    provider: str
    engine: str
    is_free: bool = True
    healthy: bool = True
    latency_ms: float | None = None
    retired: bool = False


class FreeLLMRouterPolicy:
    """Choose an eligible free candidate while preserving explicit user choice."""

    def __init__(self, *, enabled: bool = False) -> None:
        self.enabled = enabled

    @staticmethod
    def _eligible(candidate: FreeModelCandidate) -> bool:
        return (
            bool(candidate.name.strip())
            and bool(candidate.provider.strip())
            and bool(candidate.engine.strip())
            and candidate.is_free
            and candidate.healthy
            and not candidate.retired
        )

    def choose(
        self,
        candidates: Iterable[FreeModelCandidate],
        *,
        current_model: str | None = None,
    ) -> FreeModelCandidate | None:
        """Return an eligible candidate or ``None`` when the policy is disabled."""
        if not self.enabled:
            return None

        eligible = [candidate for candidate in candidates if self._eligible(candidate)]
        if not eligible:
            return None

        if current_model:
            explicit = next((candidate for candidate in eligible if candidate.name == current_model), None)
            if explicit is not None:
                return explicit

        return min(
            eligible,
            key=lambda candidate: (
                float("inf") if candidate.latency_ms is None else max(candidate.latency_ms, 0),
                candidate.name,
            ),
        )
