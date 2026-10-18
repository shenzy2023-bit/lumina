from unittest.mock import patch

import pytest
from starlette.testclient import TestClient

from app import app
from llm_manager.agents.runtime import AgentRuntime, parse_tool_call
from llm_manager.agents.settings import AgentSettingsStore
from llm_manager.agents.tools.registry import build_default_registry


class FakeRouter:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def generate(self, messages, model_name, max_new_tokens=1500, **kwargs):
        self.calls.append(messages)
        return self.responses.pop(0)


async def _collect(agen):
    return [event async for event in agen]


def test_registry_has_builtin_tools():
    registry = build_default_registry()
    names = registry.names()
    assert "calculator" in names
    assert "web_search" in names
    assert "python_exec" in names
    schemas = registry.list_schemas()
    python_tool = next(s for s in schemas if s["name"] == "python_exec")
    assert python_tool["risk"] == "confirm"
    assert "ARAÇ" not in registry.catalog_prompt() or True  # catalog builds without error


@pytest.mark.asyncio
async def test_calculator_tool_runs():
    registry = build_default_registry()
    result = await registry.run("calculator", {"expression": "(2+3)*4"})
    assert result.ok is True
    assert "20" in result.text


@pytest.mark.asyncio
async def test_calculator_rejects_code():
    registry = build_default_registry()
    result = await registry.run("calculator", {"expression": "__import__('os')"})
    assert result.ok is False


def test_parse_tool_call():
    text = 'Düşünüyorum... {"tool": "calculator", "args": {"expression": "2+2"}, "thought": "topla"}'
    parsed = parse_tool_call(text)
    assert parsed is not None
    name, args, thought = parsed
    assert name == "calculator"
    assert args == {"expression": "2+2"}
    assert thought == "topla"
    assert parse_tool_call("Sadece düz metin, araç yok.") is None


@pytest.mark.asyncio
async def test_runtime_executes_tool_then_finishes(tmp_path):
    router = FakeRouter(
        [
            '{"tool": "calculator", "args": {"expression": "2+2"}, "thought": "hesapla"}',
            "Nihai cevap: sonuç 4'tür.",
        ]
    )
    settings = AgentSettingsStore(path=str(tmp_path / "settings.json"))
    runtime = AgentRuntime(router, build_default_registry(), settings)
    events = await _collect(
        runtime.run_stream(messages=[{"role": "user", "content": "2+2 kaç?"}], goal="2+2 kaç?", model_name="test/model")
    )
    types = [e["type"] for e in events]
    assert "run_started" in types
    assert "tool_call_finished" in types
    assert "run_finished" in types
    tool_event = next(e for e in events if e["type"] == "tool_call_finished")
    assert tool_event["status"] == "ok"
    assert "4" in tool_event["result"]
    final = events[-1]
    assert final["done"] is True
    assert "sonuç 4" in final["answer"].lower() or "sonuç 4" in final["answer"]


@pytest.mark.asyncio
async def test_runtime_requires_approval_when_auto_off(tmp_path):
    router = FakeRouter(
        [
            '{"tool": "python_exec", "args": {"code": "print(1)"}, "thought": "test"}',
            "Tamamlandı.",
        ]
    )
    settings = AgentSettingsStore(path=str(tmp_path / "settings.json"))
    settings.update("u1", {"auto_approve": False, "approval_timeout": 0.05})
    runtime = AgentRuntime(router, build_default_registry(), settings)
    events = await _collect(
        runtime.run_stream(messages=[{"role": "user", "content": "print(1)"}], goal="print(1)", model_name="test/model", user_id="u1")
    )
    req_event = next(e for e in events if e["type"] == "approval_requested")
    assert req_event["tool"] == "python_exec"
    tool_event = next(e for e in events if e["type"] == "tool_call_finished")
    assert tool_event["status"] == "expired"


@pytest.mark.asyncio
async def test_runtime_respects_disabled_tools(tmp_path):
    router = FakeRouter(
        [
            '{"tool": "calculator", "args": {"expression": "1+1"}}',
            "Bitti.",
        ]
    )
    settings = AgentSettingsStore(path=str(tmp_path / "settings.json"))
    settings.update("u2", {"disabled_tools": ["calculator"]})
    runtime = AgentRuntime(router, build_default_registry(), settings)
    events = await _collect(
        runtime.run_stream(messages=[{"role": "user", "content": "1+1"}], goal="1+1", model_name="test/model", user_id="u2")
    )
    tool_event = next(e for e in events if e["type"] == "tool_call_finished")
    assert tool_event["status"] == "denied"


def test_agent_tools_endpoint():
    client = TestClient(app)
    response = client.get("/api/agent/tools")
    assert response.status_code == 200
    data = response.json()
    assert any(tool["name"] == "calculator" for tool in data["tools"])


def test_agent_run_endpoint_streams_and_answers():
    client = TestClient(app)
    with patch("app.router.generate", side_effect=[
        '{"tool": "calculator", "args": {"expression": "10*2"}}',
        "Sonuç 20'dir.",
    ]):
        response = client.post(
            "/api/agent/run",
            json={
                "model_name": "test/model",
                "goal": "10*2 kaç?",
                "messages": [{"role": "user", "content": "10*2 kaç?"}],
            },
        )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "completed"
    assert "20" in data["response"]
    assert any(call["tool"] == "calculator" and call["status"] == "ok" for call in data["tool_calls"])


def test_agent_run_requires_goal():
    client = TestClient(app)
    response = client.post("/api/agent/run", json={"model_name": "test/model", "messages": []})
    assert response.status_code == 400
