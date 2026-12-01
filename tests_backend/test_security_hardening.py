"""Güvenlik sertleştirme regresyon testleri.

Bu dosya, denetim raporundaki (security-audit run-1) düzeltmelerin geri
dönmediğini doğrular. Her test, kapatılan bir sınır ihlalini temsil eder.
"""

from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException
from starlette.testclient import TestClient

import app as app_module
from app import app
from llm_manager.core import anon_quota
from llm_manager.core.deep_research import is_safe_remote_url
from llm_manager.core.session_manager import SessionManager

ADMIN_KEY = "test-admin-key"


@pytest.fixture
def admin_headers():
    with patch.object(app_module.admin_manager, "admin_key", ADMIN_KEY):
        yield {"X-Admin-Key": ADMIN_KEY}


@pytest.fixture(autouse=True)
def _reset_quota():
    anon_quota.reset()
    yield
    anon_quota.reset()


client = TestClient(app)


# ── Persona yazma ucu yönetici gerektirir ──────────────────────────────────
def test_persona_create_requires_admin():
    response = client.post(
        "/api/personas",
        json={"name": "x", "description": "y", "system_prompt": "z"},
    )
    assert response.status_code == 401


def test_persona_create_allowed_with_admin(admin_headers, tmp_path, monkeypatch):
    # Depoyu kirletmemek için persona dosyasını geçici dizine yönlendir.
    from llm_manager.core import persona_manager as persona_module

    monkeypatch.setattr(persona_module, "PERSONAS_FILE", str(tmp_path / "personas.json"))

    response = client.post(
        "/api/personas",
        json={"name": "pytest-persona", "description": "d", "system_prompt": "s"},
        headers=admin_headers,
    )
    assert response.status_code == 200
    persona_id = response.json()["id"]

    deleted = client.delete(f"/api/personas/{persona_id}", headers=admin_headers)
    assert deleted.status_code == 200


def test_persona_delete_requires_admin():
    response = client.delete("/api/personas/does-not-matter")
    assert response.status_code == 401


# ── Host metrikleri yönetici gerektirir ────────────────────────────────────
def test_system_stats_requires_admin():
    assert client.get("/api/system/stats").status_code == 401


# ── LLM yardımcı ucu kimlik gerektirir ─────────────────────────────────────
def test_title_generation_requires_identity():
    response = client.post("/api/title", json={"model_name": "gemini/x", "prompt": "merhaba"})
    assert response.status_code == 401


# ── Login hesap enumerasyonu yapmaz ────────────────────────────────────────
def test_login_unknown_account_and_wrong_password_are_indistinguishable():
    manager = app_module.session_manager
    fake_client = MagicMock()
    fake_client.auth.sign_in_with_password.side_effect = Exception("Invalid login credentials")
    with patch.object(manager, "client", fake_client):
        unknown = client.post("/api/auth/login", json={"identifier": "yok@ornek.com", "password": "x"})
        wrong = client.post("/api/auth/login", json={"identifier": "var@ornek.com", "password": "x"})

    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json()["detail"] == wrong.json()["detail"] == "E-posta veya şifre hatalı."


# ── Anonim kota ────────────────────────────────────────────────────────────
def test_anon_quota_blocks_after_limit():
    key = "stt:1.2.3.4"
    allowed, _ = anon_quota.consume(key, limit=2)
    assert allowed
    allowed, _ = anon_quota.consume(key, limit=2)
    assert allowed
    allowed, remaining = anon_quota.consume(key, limit=2)
    assert not allowed and remaining == 0


def test_anon_quota_exempts_verified_users(monkeypatch):
    calls = []
    monkeypatch.setattr(app_module, "_consume_anon_quota", lambda *a, **k: calls.append(a) or (False, 0))
    # Doğrulanmış kimlik: kota fonksiyonu hiç çağrılmamalı.
    app_module._enforce_anon_quota(MagicMock(), "11111111-1111-1111-1111-111111111111", "chat")
    assert calls == []


def test_anon_quota_rejects_guest_when_exhausted(monkeypatch):
    monkeypatch.setattr(app_module, "_consume_anon_quota", lambda *a, **k: (False, 0))
    with pytest.raises(HTTPException) as exc:
        app_module._enforce_anon_quota(MagicMock(), "guest_abcd1234", "chat")
    assert exc.value.status_code == 429


# ── analytics_logs: misafir yazımı yok ─────────────────────────────────────
def test_log_analytics_skips_guests():
    manager = SessionManager("https://mock.supabase.co", "mock_key")
    manager._client_for = MagicMock(side_effect=AssertionError("guest için DB'ye yazılmamalı"))
    manager.log_analytics("guest_abcd1234", "gemini/x", "prompt", "response", None)


# ── Paylaşım okuması RPC üzerinden ─────────────────────────────────────────
def test_get_shared_session_uses_rpc_and_respects_expiry():
    manager = SessionManager("https://mock.supabase.co", "mock_key")
    fake_client = MagicMock()
    fake_client.rpc.return_value.execute.return_value = MagicMock(data=None)
    manager._client_for = MagicMock(return_value=fake_client)

    assert manager.get_shared_session("public-id-1234") is None
    fake_client.rpc.assert_called_once()


# ── SSRF koruması ──────────────────────────────────────────────────────────
@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/admin",
        "http://localhost:8080/x",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/internal",
        "file:///etc/passwd",
        "http://user:pass@example.com/x",
    ],
)
def test_is_safe_remote_url_blocks_internal_targets(url):
    assert is_safe_remote_url(url) is False


def test_is_safe_remote_url_allows_public_https():
    assert is_safe_remote_url("https://example.com/article") is True


# ── Sırlar diske yazılmaz ──────────────────────────────────────────────────
def test_save_settings_never_persists_api_keys(tmp_path, monkeypatch):
    from llm_manager import config as config_module

    target = tmp_path / "settings.json"
    monkeypatch.setattr(config_module, "SETTINGS_FILE", str(target))
    monkeypatch.setattr(config_module.Config, "GEMINI_API_KEY", "AIza-secret-value")

    config_module.Config.save_settings()

    written = target.read_text(encoding="utf-8")
    assert "AIza-secret-value" not in written
    assert "models_dir" in written
