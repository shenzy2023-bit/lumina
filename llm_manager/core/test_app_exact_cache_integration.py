import ast
from pathlib import Path


APP_PATH = Path(__file__).resolve().parents[2] / "app.py"


def _function(tree: ast.AST, name: str):
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name:
            return node
    raise AssertionError(f"Function not found: {name}")


def _has_call(node: ast.AST, function_name: str, receiver: str | None = None) -> bool:
    for child in ast.walk(node):
        if not isinstance(child, ast.Call):
            continue
        func = child.func
        if isinstance(func, ast.Name) and receiver is None and func.id == function_name:
            return True
        if (
            receiver
            and isinstance(func, ast.Attribute)
            and func.attr == function_name
            and isinstance(func.value, ast.Name)
            and func.value.id == receiver
        ):
            return True
    return False


def test_normal_chat_wires_opt_in_exact_cache():
    tree = ast.parse(APP_PATH.read_text(encoding="utf-8"))
    chat = _function(tree, "chat")

    assert _has_call(chat, "build_cache_key")
    assert _has_call(chat, "get", receiver="exact_response_cache")
    assert _has_call(chat, "put", receiver="exact_response_cache")


def test_stream_chat_wires_opt_in_exact_cache():
    tree = ast.parse(APP_PATH.read_text(encoding="utf-8"))
    chat_stream = _function(tree, "chat_stream")
    event_generator = _function(chat_stream, "event_generator")

    assert _has_call(event_generator, "build_cache_key")
    assert _has_call(event_generator, "get", receiver="exact_response_cache")
    assert _has_call(event_generator, "put", receiver="exact_response_cache")
