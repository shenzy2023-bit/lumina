import asyncio

from starlette.testclient import TestClient

from app import app
from llm_manager.agents.approvals import ApprovalBroker, get_approval_broker
from llm_manager.agents.repository import InMemoryRunRepository
from llm_manager.agents.runtime import AgentRuntime
from llm_manager.agents.settings import AgentSettingsStore
from llm_manager.agents.tools.base import RiskLevel, Tool, ToolResult
from llm_manager.agents.tools.registry import ToolRegistry

client = TestClient(app)


def test_broker_resolve_unblocks_wait():
    broker = ApprovalBroker()

    async def _scenario():
        task = asyncio.create_task(broker.wait("run_1", "call_1", timeout=5))
        await asyncio.sleep(0.01)
        broker.resolve("run_1", "call_1", approved=True)
        return await task

    assert asyncio.run(_scenario()) is True


def test_broker_wait_times_out_to_none():
    broker = ApprovalBroker()
    assert asyncio.run(broker.wait("run_1", "call_1", timeout=0.05)) is None


def test_broker_cancel_short_circuits():
    broker = ApprovalBroker()
    broker.cancel("run_1")
    assert broker.is_cancelled("run_1") is True


async def dummy_handler(**kwargs):
    return ToolResult(ok=True, text="executed confirm tool")


def make_confirm_tool():
    return Tool(
        name="dummy_confirm",
        description="A dummy tool requiring confirmation",
        parameters={"type": "object", "properties": {}},
        handler=dummy_handler,
        risk=RiskLevel.CONFIRM,
    )


class MockRouter:
    def __init__(self, responses):
        self.responses = list(responses)

    def generate(self, messages, model_name, max_tokens, temperature=0.0):
        if self.responses:
            return self.responses.pop(0)
        return "Nihai cevap."


def test_runtime_pauses_for_approval_and_executes_when_approved(tmp_path):
    broker = ApprovalBroker()
    registry = ToolRegistry()
    registry.register(make_confirm_tool())

    settings_file = str(tmp_path / "settings.json")
    store = AgentSettingsStore(path=settings_file)
    store.update("user_1", {"auto_approve": False, "approval_timeout": 5})

    router = MockRouter([
        '{"tool": "dummy_confirm", "args": {}, "thought": "running risky action"}',
        "Her şey tamam.",
    ])
    repo = InMemoryRunRepository()
    runtime = AgentRuntime(
        router,
        registry=registry,
        settings_store=store,
        repository=repo,
        approvals=broker,
    )

    async def _run():
        events = []
        stream = runtime.run_stream(
            messages=[],
            goal="test confirm tool",
            model_name="mock",
            user_id="user_1",
        )
        async for ev in stream:
            events.append(ev)
            if ev.get("type") == "approval_requested":
                broker.resolve(ev["run_id"], ev["call_id"], approved=True)
        return events

    events = asyncio.run(_run())
    event_types = [e.get("type") for e in events]
    assert "approval_requested" in event_types
    tool_finished = next(e for e in events if e.get("type") == "tool_call_finished")
    assert tool_finished["status"] == "ok"
    assert "executed confirm tool" in tool_finished["result"]


def test_runtime_denies_tool_when_rejected(tmp_path):
    broker = ApprovalBroker()
    registry = ToolRegistry()
    registry.register(make_confirm_tool())

    settings_file = str(tmp_path / "settings.json")
    store = AgentSettingsStore(path=settings_file)
    store.update("user_1", {"auto_approve": False, "approval_timeout": 5})

    router = MockRouter([
        '{"tool": "dummy_confirm", "args": {}, "thought": "running risky action"}',
        "Reddedildi, vazgeçildi.",
    ])
    repo = InMemoryRunRepository()
    runtime = AgentRuntime(
        router,
        registry=registry,
        settings_store=store,
        repository=repo,
        approvals=broker,
    )

    async def _run():
        events = []
        stream = runtime.run_stream(
            messages=[],
            goal="test confirm tool reject",
            model_name="mock",
            user_id="user_1",
        )
        async for ev in stream:
            events.append(ev)
            if ev.get("type") == "approval_requested":
                broker.resolve(ev["run_id"], ev["call_id"], approved=False)
        return events

    events = asyncio.run(_run())
    tool_finished = next(e for e in events if e.get("type") == "tool_call_finished")
    assert tool_finished["status"] == "denied"
    assert "reddetti" in tool_finished["result"]


def test_runtime_stops_on_cancel(tmp_path):
    broker = ApprovalBroker()
    registry = ToolRegistry()

    settings_file = str(tmp_path / "settings.json")
    store = AgentSettingsStore(path=settings_file)

    router = MockRouter([
        "thinking...",
    ])
    repo = InMemoryRunRepository()
    runtime = AgentRuntime(
        router,
        registry=registry,
        settings_store=store,
        repository=repo,
        approvals=broker,
    )

    async def _run():
        events = []
        stream = runtime.run_stream(
            messages=[],
            goal="test cancel",
            model_name="mock",
            user_id="user_1",
        )
        async for ev in stream:
            events.append(ev)
            if ev.get("type") == "run_started":
                broker.cancel(ev["run_id"])
        return events

    events = asyncio.run(_run())
    event_types = [e.get("type") for e in events]
    assert "run_cancelled" in event_types
    final = next(e for e in events if e.get("type") == "run_finished")
    assert final["status"] == "cancelled"


def test_decision_endpoint_resolves_pending_call():
    broker = get_approval_broker()

    resp = client.post("/api/agent/runs/run_x/decision", json={"call_id": "call_x", "approved": True})
    assert resp.status_code == 200
    assert resp.json()["ok"] is True
    assert asyncio.run(broker.wait("run_x", "call_x", timeout=0.1)) is True


def test_cancel_endpoint_marks_run_cancelled():
    broker = get_approval_broker()

    resp = client.post("/api/agent/runs/run_zzz/cancel")
    assert resp.status_code == 200
    assert resp.json()["cancelled"] is True
    assert broker.is_cancelled("run_zzz") is True


def test_agent_runs_history_endpoints():
    resp = client.get("/api/agent/runs")
    assert resp.status_code == 200
    assert "runs" in resp.json()

    resp_404 = client.get("/api/agent/runs/nonexistent_run_12345")
    assert resp_404.status_code == 404
