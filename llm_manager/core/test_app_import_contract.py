import ast
from pathlib import Path


APP_PATH = Path(__file__).resolve().parents[2] / "app.py"


def test_app_imports_callable_used_by_runtime_annotations():
    tree = ast.parse(APP_PATH.read_text(encoding="utf-8"))
    imported_names = set()
    for node in tree.body:
        if isinstance(node, ast.ImportFrom) and node.module == "typing":
            imported_names.update(alias.asname or alias.name for alias in node.names)

    assert "Callable" in imported_names
