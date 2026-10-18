from llm_manager.agents.repository import InMemoryRunRepository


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
