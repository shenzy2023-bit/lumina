import pytest
from unittest.mock import patch, MagicMock
from starlette.testclient import TestClient
from app import app
from llm_manager.core.model_registry import ModelRegistry
from llm_manager.engines.gemini_engine import GeminiEngine
from llm_manager.core.agent_manager import AgentManager


def test_gemini_38_flash_in_registry():
    registry = ModelRegistry()
    registry.scan_models()
    info = registry.get_model_info("gemini/gemini-3.8-flash")
    assert info is not None
    assert info["recommended_engine"] == "gemini"


def test_gemini_38_flash_engine_resolution():
    engine = GeminiEngine("gemini/gemini-3.8-flash", "cloud")
    assert engine.gemini_model_id == "gemini-3.8-flash"
    assert engine._get_api_model() == "gemini-2.5-flash"


@pytest.mark.asyncio
async def test_agent_manager_prepare_context():
    mgr = AgentManager.get_instance()
    dict_messages = [{"role": "user", "content": "Türkiye'nin başkenti neresidir ve tarihi nedir?"}]
    request_mock = MagicMock(web_search=False)
    
    with patch.object(mgr, "prepare_agent_context", wraps=mgr.prepare_agent_context):
        meta = await mgr.prepare_agent_context(request_mock, dict_messages)
        assert meta["agent_mode"] is True
        assert any("AJAN MODU" in m.get("content", "") for m in dict_messages if m.get("role") == "system")


def test_chat_endpoint_agent_mode_no_503():
    client = TestClient(app)
    
    # Mock router.generate to return a simulated agent response
    with patch("app.router.generate", return_value="Ajan analizi tamamlandı: Başkent Ankara'dır."):
        response = client.post("/api/chat", json={
            "model_name": "gemini/gemini-3.8-flash",
            "messages": [{"role": "user", "content": "Ankara hakkında bilgi ver"}],
            "agent_mode": True,
            "stream": False
        })
        assert response.status_code == 200
        data = response.json()
        assert "Ajan analizi tamamlandı" in data.get("response", "")


def test_chat_stream_agent_mode():
    client = TestClient(app)
    
    with patch("app.router.get_engine") as mock_get_engine:
        mock_engine = MagicMock()
        mock_engine.generate.return_value = "Otonom plan başarıyla icra edildi."
        # No stream_generate so it falls back to executor generate with simulated chunks
        delattr(mock_engine, "stream_generate")
        mock_get_engine.return_value = mock_engine

        response = client.post("/api/chat/stream", json={
            "model_name": "gemini/gemini-3.8-flash",
            "messages": [{"role": "user", "content": "Plan hazırla"}],
            "agent_mode": True,
            "stream": True
        })
        assert response.status_code == 200
        assert "done" in response.text
