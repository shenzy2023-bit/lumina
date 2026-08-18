import ast
from pathlib import Path


APP_PATH = Path(__file__).resolve().parents[2] / "app.py"


def _find_function(tree: ast.AST, name: str):
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name:
            return node
    raise AssertionError(f"Function not found: {name}")


def test_normal_stream_completion_yield_is_not_guarded_by_mem0():
    tree = ast.parse(APP_PATH.read_text(encoding="utf-8"))
    chat_stream = _find_function(tree, "chat_stream")
    event_generator = _find_function(chat_stream, "event_generator")

    for node in ast.walk(event_generator):
        if not isinstance(node, ast.If):
            continue
        mentions_mem0 = any(
            isinstance(child, ast.Attribute)
            and isinstance(child.value, ast.Name)
            and child.value.id == "request"
            and child.attr == "use_mem0"
            for child in ast.walk(node.test)
        )
        if not mentions_mem0:
            continue
        guarded_yields = [
            child
            for child in node.body
            if isinstance(child, ast.Expr) and isinstance(child.value, ast.Yield)
        ]
        assert not guarded_yields, "normal stream completion must not depend on use_mem0"
