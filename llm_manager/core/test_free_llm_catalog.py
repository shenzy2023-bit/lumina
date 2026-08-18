from llm_manager.core.free_llm_catalog import FreeLLMCatalog


def test_catalog_keeps_only_verified_free_allowlisted_models():
    catalog = FreeLLMCatalog.from_records(
        [
            {
                "provider": "OpenRouter",
                "model_id": "meta-llama/llama-3.3-8b-instruct:free",
                "verified": True,
                "is_free": True,
            },
            {
                "provider": "GitHub Models",
                "model_id": "openai/gpt-4o",
                "verified": True,
                "is_free": True,
            },
            {
                "provider": "Unknown Provider",
                "model_id": "unknown/free",
                "verified": True,
                "is_free": True,
            },
            {
                "provider": "Groq",
                "model_id": "groq/paid",
                "verified": True,
                "is_free": False,
            },
        ]
    )

    records = catalog.model_records()

    assert [record["name"] for record in records] == [
        "openrouter/meta-llama/llama-3.3-8b-instruct:free"
    ]
    assert records[0]["recommended_engine"] == "openrouter"
    assert records[0]["catalog_source"] == "awesome-freellm-apis"
    assert records[0]["is_free"] is True


def test_catalog_normalizes_provider_endpoint_and_auth_metadata():
    catalog = FreeLLMCatalog.from_records(
        [
            {
                "provider": "Google Gemini",
                "name": "gemini/gemini-2.5-flash",
                "verified": True,
                "is_free": True,
            }
        ]
    )

    record = catalog.model_records()[0]

    assert record["recommended_engine"] == "gemini"
    assert record["provider_base_url"] == "https://generativelanguage.googleapis.com/v1beta/openai/"
    assert record["auth_type"] == "api_key"


def test_catalog_deduplicates_model_names_and_ignores_retired_records():
    catalog = FreeLLMCatalog.from_records(
        [
            {
                "provider": "Groq",
                "model_id": "llama-3.1-8b-instant",
                "verified": True,
                "is_free": True,
            },
            {
                "provider": "Groq",
                "model_id": "llama-3.1-8b-instant",
                "verified": True,
                "is_free": True,
            },
            {
                "provider": "Groq",
                "model_id": "old-model",
                "verified": True,
                "is_free": True,
                "retired": True,
            },
        ]
    )

    records = catalog.model_records()

    assert [record["name"] for record in records] == ["groq/llama-3.1-8b-instant"]


def test_registry_can_merge_validated_catalog_without_replacing_existing_models():
    from llm_manager.core.model_registry import ModelRegistry

    registry = ModelRegistry()
    registry.models["gemini/existing"] = {
        "path": "cloud",
        "recommended_engine": "gemini",
        "type": "cloud",
    }
    catalog = FreeLLMCatalog.from_records(
        [
            {
                "provider": "Groq",
                "model_id": "llama-3.3-70b-versatile",
                "verified": True,
                "is_free": True,
            }
        ]
    )

    added = registry.merge_free_catalog(catalog)

    assert added == 1
    assert "gemini/existing" in registry.models
    assert registry.get_model_info("groq/llama-3.3-70b-versatile")["is_free"] is True


def test_catalog_loads_records_from_json_file(tmp_path):
    source = tmp_path / "catalog.json"
    source.write_text(
        '{"records": [{"provider": "Groq", "model_id": "llama-free", "verified": true, "is_free": true}]}',
        encoding="utf-8",
    )

    catalog = FreeLLMCatalog.from_json_file(source)

    assert catalog.model_records()[0]["name"] == "groq/llama-free"


def test_registry_catalog_file_is_disabled_by_default(tmp_path):
    source = tmp_path / "catalog.json"
    source.write_text(
        '{"records": [{"provider": "Groq", "model_id": "llama-free", "verified": true, "is_free": true}]}',
        encoding="utf-8",
    )
    from llm_manager.core.model_registry import ModelRegistry

    registry = ModelRegistry()

    assert registry.merge_free_catalog_file(source, enabled=False) == 0
    assert registry.models == {}


def test_registry_catalog_file_adds_validated_records_when_enabled(tmp_path):
    source = tmp_path / "catalog.json"
    source.write_text(
        '{"records": [{"provider": "Groq", "model_id": "llama-free", "verified": true, "is_free": true}]}',
        encoding="utf-8",
    )
    from llm_manager.core.model_registry import ModelRegistry

    registry = ModelRegistry()

    assert registry.merge_free_catalog_file(source, enabled=True) == 1
    assert "groq/llama-free" in registry.models


def test_registry_catalog_file_can_filter_to_configured_engines(tmp_path):
    source = tmp_path / "catalog.json"
    source.write_text(
        '{"records": [{"provider": "Groq", "model_id": "llama-free", "verified": true, "is_free": true}]}',
        encoding="utf-8",
    )
    from llm_manager.core.model_registry import ModelRegistry

    registry = ModelRegistry()

    assert registry.merge_free_catalog_file(source, enabled=True, allowed_engines={"gemini"}) == 0
    assert "groq/llama-free" not in registry.models


def test_configured_free_llm_engines_only_include_available_keys(monkeypatch):
    from llm_manager.config import Config

    monkeypatch.setattr(Config, "GEMINI_API_KEY", "gemini-key")
    monkeypatch.setattr(Config, "GROQ_API_KEY", "")
    monkeypatch.setattr(Config, "OPENROUTER_API_KEY", "openrouter-key")

    assert Config.configured_free_llm_engines() == {"gemini", "openrouter"}


def test_registry_refresh_models_reapplies_catalog_after_provider_scan(tmp_path):
    source = tmp_path / "catalog.json"
    source.write_text(
        '{"records": [{"provider": "Groq", "model_id": "llama-free", "verified": true, "is_free": true}]}',
        encoding="utf-8",
    )
    from llm_manager.core.model_registry import ModelRegistry

    registry = ModelRegistry()
    registry.scan_models = lambda: registry.models.update({
        "gemini/base": {"path": "cloud", "recommended_engine": "gemini", "type": "cloud"}
    })

    added = registry.refresh_models(
        str(source),
        catalog_enabled=True,
        allowed_engines={"groq"},
    )

    assert added == 1
    assert "gemini/base" in registry.models
    assert "groq/llama-free" in registry.models


def test_checked_in_seed_catalog_is_loadable_and_allowlisted():
    from pathlib import Path

    seed_path = Path(__file__).resolve().parents[2] / "config" / "free_llm_catalog.json"
    records = FreeLLMCatalog.from_json_file(seed_path).model_records()

    assert len(records) == 5
    assert all(record["recommended_engine"] == "openrouter" for record in records)
    assert all(record["is_free"] is True for record in records)


def test_registry_enriches_existing_provider_record_with_catalog_validation():
    from llm_manager.core.model_registry import ModelRegistry

    registry = ModelRegistry()
    registry.models["openrouter/openai/gpt-oss-20b:free"] = {
        "path": "cloud",
        "recommended_engine": "openrouter",
        "type": "cloud",
        "is_free": True,
    }
    catalog = FreeLLMCatalog.from_records(
        [
            {
                "provider": "OpenRouter",
                "model_id": "openai/gpt-oss-20b:free",
                "verified": True,
                "is_free": True,
            }
        ]
    )

    added = registry.merge_free_catalog(catalog)

    assert added == 0
    assert registry.models["openrouter/openai/gpt-oss-20b:free"]["catalog_source"] == "awesome-freellm-apis"
    assert registry.models["openrouter/openai/gpt-oss-20b:free"]["provider_base_url"] == "https://openrouter.ai/api/v1"
