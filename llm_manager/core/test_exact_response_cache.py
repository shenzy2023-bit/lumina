from llm_manager.core.exact_response_cache import ExactResponseCache


def test_exact_cache_returns_value_for_same_key():
    now = [100.0]
    cache = ExactResponseCache(ttl_seconds=60, max_entries=10, clock=lambda: now[0])

    cache.put("key", "answer")

    assert cache.get("key") == "answer"


def test_exact_cache_expires_without_another_provider_call():
    now = [100.0]
    cache = ExactResponseCache(ttl_seconds=10, max_entries=10, clock=lambda: now[0])
    cache.put("key", "answer")

    now[0] = 111.0

    assert cache.get("key") is None


def test_exact_cache_evicts_oldest_entry_at_capacity():
    now = [100.0]
    cache = ExactResponseCache(ttl_seconds=60, max_entries=2, clock=lambda: now[0])
    cache.put("first", "1")
    cache.put("second", "2")
    cache.put("third", "3")

    assert cache.get("first") is None
    assert cache.get("second") == "2"
    assert cache.get("third") == "3"


def test_exact_cache_key_isolated_by_user_model_and_features():
    from llm_manager.core.exact_response_cache import build_cache_key

    base = dict(
        user_scope="user-1",
        model_name="groq/free",
        messages=[{"role": "user", "content": "Merhaba"}],
        system_prompt="default",
        feature_flags={"use_mem0": False, "use_rag": False},
    )

    assert build_cache_key(**base) == build_cache_key(**base)
    assert build_cache_key(**base) != build_cache_key(**{**base, "user_scope": "user-2"})
    assert build_cache_key(**base) != build_cache_key(**{**base, "model_name": "gemini/free"})
    assert build_cache_key(**base) != build_cache_key(**{**base, "feature_flags": {"use_mem0": True, "use_rag": False}})


def test_exact_cacheability_rejects_dynamic_or_context_requests():
    from llm_manager.core.exact_response_cache import is_exact_cacheable

    assert is_exact_cacheable(message_count=1, agent_mode=False, image_mode=False, web_search=False, use_mem0=False, use_rag=False, is_council_mode=False) is True
    assert is_exact_cacheable(message_count=1, agent_mode=False, image_mode=False, web_search=False, use_mem0=True, use_rag=False, is_council_mode=False) is False
    assert is_exact_cacheable(message_count=1, agent_mode=False, image_mode=False, web_search=False, use_mem0=False, use_rag=False, is_council_mode=True) is False
    assert is_exact_cacheable(message_count=7, agent_mode=False, image_mode=False, web_search=False, use_mem0=False, use_rag=False, is_council_mode=False) is False
