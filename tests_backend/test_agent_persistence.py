import asyncio

from llm_manager.agents.repository import InMemoryRunRepository
from llm_manager.agents.runtime import AgentRuntime


def _run(rid="run_1", user="user_a"):
    return {"id": rid, "user_id": user, "goal": "g", "model": "m",
            "status": "running", "steps": [], "tool_calls": [], "answer": ""}


def test_inmemory_add_and_get():
    repo = InMemoryRunRepository()
    repo.add(_run("run_1"))
    assert repo.get("run_1")["goal"] == "g"


def test_inmemory_update_and_list_isolated_by_user():
    repo = InMemoryRunRepository()
    repo.add(_run("run_1", "user_a"))
    repo.add(_run("run_2", "user_b"))
    repo.update("run_1", {"status": "completed", "answer": "42"})
    assert repo.get("run_1")["status"] == "completed"
    assert [r["id"] for r in repo.list_for_user("user_a")] == ["run_1"]
    assert [r["id"] for r in repo.list_for_user("user_b")] == ["run_2"]


def test_inmemory_list_returns_newest_first():
    repo = InMemoryRunRepository()
    for i in range(3):
        repo.add(_run(f"run_{i}"))
    assert [r["id"] for r in repo.list_for_user("user_a")] == ["run_2", "run_1", "run_0"]


class _FakeRouter:
    def __init__(self, replies):
        self._replies = list(replies)

    def generate(self, messages, model_name, max_tokens, **kwargs):
        return self._replies.pop(0)


def test_run_stream_persists_via_repository():
    repo = InMemoryRunRepository()
    runtime = AgentRuntime(_FakeRouter(["Sonuç 42."]), repository=repo)
    events = []

    async def _consume():
        async for event in runtime.run_stream(
            messages=[{"role": "user", "content": "cevap"}],
            goal="cevap", model_name="fake",
        ):
            events.append(event)

    asyncio.run(_consume())
    assert events[0]["type"] == "run_started"
    run_id = events[0]["run_id"]
    stored = repo.get(run_id)
    assert stored is not None
    assert stored["status"] == "completed"
    assert stored["answer"] == "Sonuç 42."

