import pytest
import inspect
from llm_manager.core.session_manager import SessionManager
from llm_manager.core.web_research import classify_query
from llm_manager.engines.anthropic_engine import AnthropicEngine
from llm_manager.engines.groq_engine import GroqEngine
from llm_manager.engines.gemini_engine import GeminiEngine


def test_session_manager_verifies_token_with_supabase():
    sm = SessionManager(supabase_url="https://dummy.supabase.co", supabase_key="dummy-key")
    class Auth:
        @staticmethod
        def get_user(token):
            if token == "valid-token":
                return type("Response", (), {"user": type("User", (), {"id": "verified-user"})()})()
            raise ValueError("invalid token")

    sm.client = type("Client", (), {"auth": Auth()})()
    assert sm.user_id_from_token("valid-token") == "verified-user"
    assert sm.user_id_from_token("forged-token") is None


def test_web_research_no_unwanted_search():
    # Regular queries with freshness terms should NOT trigger web search if explicit_web_search=False
    q1 = "Python son sürümünde hangi özellikler geldi?"
    d1 = classify_query(q1, explicit_web_search=False)
    assert d1.should_search is False

    q2 = "Bu kodu incele ve hataları bul"
    d2 = classify_query(q2, explicit_web_search=False)
    assert d2.should_search is False

    # Explicit search flag should trigger search
    d3 = classify_query(q1, explicit_web_search=True)
    assert d3.should_search is True

    # Explicit phrase in prompt should trigger search
    q4 = "internette ara ve bana en son haberleri ver"
    d4 = classify_query(q4, explicit_web_search=False)
    assert d4.should_search is True


def test_engines_stream_generate_signatures():
    anthropic_engine = AnthropicEngine("anthropic/claude-3-haiku-20240307", "cloud")
    assert inspect.isasyncgenfunction(anthropic_engine.stream_generate) or inspect.iscoroutinefunction(anthropic_engine.stream_generate)

    groq_engine = GroqEngine("groq/llama-3.1-8b-instant", "cloud")
    assert inspect.isasyncgenfunction(groq_engine.stream_generate) or inspect.iscoroutinefunction(groq_engine.stream_generate)

    gemini_engine = GeminiEngine("gemini/gemini-2.5-flash", "cloud")
    assert inspect.isasyncgenfunction(gemini_engine.stream_generate) or inspect.iscoroutinefunction(gemini_engine.stream_generate)


def test_prompt_enhance_endpoint():
    from starlette.testclient import TestClient
    from app import app
    client = TestClient(app)
    
    # Test empty prompt rejected
    res_empty = client.post("/api/prompt/enhance", json={"prompt": ""})
    assert res_empty.status_code == 400

    # Test valid prompt
    res = client.post("/api/prompt/enhance", json={"prompt": "bana bir login formu yaz"})
    assert res.status_code == 200
    data = res.json()
    assert "enhanced_prompt" in data
    assert len(data["enhanced_prompt"]) > len("bana bir login formu yaz")
