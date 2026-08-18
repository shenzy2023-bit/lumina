from llm_manager.core.free_llm_policy import FreeLLMRouterPolicy, FreeModelCandidate


def candidate(name, provider, *, free=True, healthy=True, latency_ms=100, retired=False):
    return FreeModelCandidate(
        name=name,
        provider=provider,
        engine=provider,
        is_free=free,
        healthy=healthy,
        latency_ms=latency_ms,
        retired=retired,
    )


def test_disabled_policy_leaves_existing_router_untouched():
    policy = FreeLLMRouterPolicy(enabled=False)
    result = policy.choose(
        [candidate("groq/llama", "groq", latency_ms=80)],
        current_model="gemini/gemini-2.5-flash",
    )

    assert result is None


def test_choose_prefers_fastest_healthy_free_candidate():
    policy = FreeLLMRouterPolicy(enabled=True)
    result = policy.choose(
        [
            candidate("gemini/gemini-2.5-flash", "gemini", latency_ms=220),
            candidate("groq/llama-3.3-70b", "groq", latency_ms=95),
            candidate("openrouter/slow-free", "openrouter", latency_ms=140),
        ],
        current_model=None,
    )

    assert result is not None
    assert result.name == "groq/llama-3.3-70b"


def test_choose_excludes_paid_unhealthy_and_retired_candidates():
    policy = FreeLLMRouterPolicy(enabled=True)
    result = policy.choose(
        [
            candidate("groq/paid", "groq", free=False, latency_ms=20),
            candidate("groq/unhealthy", "groq", healthy=False, latency_ms=30),
            candidate("groq/retired", "groq", retired=True, latency_ms=40),
        ],
        current_model="gemini/gemini-2.5-flash",
    )

    assert result is None


def test_choose_respects_explicit_user_model_when_it_is_eligible():
    policy = FreeLLMRouterPolicy(enabled=True)
    result = policy.choose(
        [
            candidate("groq/fast", "groq", latency_ms=40),
            candidate("gemini/selected", "gemini", latency_ms=200),
        ],
        current_model="gemini/selected",
    )

    assert result is not None
    assert result.name == "gemini/selected"


def test_router_free_only_profile_selects_free_model_without_affecting_user_selected_mode():
    from llm_manager.core.model_registry import ModelRegistry
    from llm_manager.core.router import Router

    registry = ModelRegistry()
    registry.models = {
        "gemini/paid": {
            "path": "cloud",
            "recommended_engine": "gemini",
            "type": "cloud",
            "is_free": False,
        },
        "groq/free": {
            "path": "cloud",
            "recommended_engine": "groq",
            "type": "cloud",
            "is_free": True,
            "catalog_validated": True,
            "latency_ms": 85,
        },
        "openrouter/free": {
            "path": "cloud",
            "recommended_engine": "openrouter",
            "type": "cloud",
            "is_free": True,
            "catalog_validated": True,
            "latency_ms": 140,
        },
    }
    router = Router(registry)

    assert router.resolve_model_name("gemini/paid", "user_selected") == "gemini/paid"
    assert router.resolve_model_name("gemini/paid", "free_only") == "groq/free"


def test_normalize_routing_profile_accepts_known_profiles_and_falls_back_safely():
    from llm_manager.core.free_llm_policy import normalize_routing_profile

    assert normalize_routing_profile("free_only", "user_selected") == "free_only"
    assert normalize_routing_profile(None, "free_only") == "free_only"
    assert normalize_routing_profile("unknown", "free_only") == "free_only"


def test_routing_metadata_exposes_requested_and_effective_model():
    from llm_manager.core.free_llm_policy import routing_metadata

    assert routing_metadata("gemini/paid", "groq/free", "free_only") == {
        "routing_profile": "free_only",
        "requested_model": "gemini/paid",
        "effective_model": "groq/free",
        "model_rerouted": True,
    }


def test_router_free_only_ignores_unvalidated_free_provider_discovery():
    from llm_manager.core.model_registry import ModelRegistry
    from llm_manager.core.router import Router

    registry = ModelRegistry()
    registry.models = {
        "openrouter/unvalidated-free": {
            "path": "cloud",
            "recommended_engine": "openrouter",
            "type": "cloud",
            "is_free": True,
            "latency_ms": 1,
        },
        "groq/validated-free": {
            "path": "cloud",
            "recommended_engine": "groq",
            "type": "cloud",
            "is_free": True,
            "catalog_validated": True,
            "latency_ms": 100,
        },
    }

    assert Router(registry).resolve_model_name("gemini/paid", "free_only") == "groq/validated-free"
