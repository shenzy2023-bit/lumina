import pytest
from unittest.mock import patch, MagicMock
from starlette.testclient import TestClient
from app import app
import app as app_module
from llm_manager.core.github_explorer import extract_github_targets, fetch_github_context


def test_extract_github_targets():
    text = (
        "Şu repoyu incele: https://github.com/facebook/react ve şu dosyaya bak "
        "https://github.com/facebook/react/blob/main/packages/react/src/React.js "
        "ve tekrar https://github.com/facebook/react.git"
    )
    targets = extract_github_targets(text)
    assert len(targets) == 2
    assert targets[0]["owner"] == "facebook"
    assert targets[0]["repo"] == "react"
    assert targets[0]["path"] == ""

    assert targets[1]["owner"] == "facebook"
    assert targets[1]["repo"] == "react"
    assert targets[1]["path"] == "packages/react/src/React.js"


@pytest.mark.asyncio
async def test_fetch_github_context_mocked():
    target = {
        "owner": "testorg",
        "repo": "testrepo",
        "ref": "main",
        "path": ""
    }
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "description": "Awesome test repository",
        "stargazers_count": 1234,
        "forks_count": 56,
        "language": "TypeScript",
        "default_branch": "main"
    }

    mock_readme = MagicMock()
    mock_readme.status_code = 200
    import base64
    mock_readme.json.return_value = {
        "content": base64.b64encode(b"# Test Repo\nHello world readme content").decode()
    }

    with patch("requests.get", side_effect=[mock_resp, mock_readme]):
        ctx = await fetch_github_context(target)
        assert ctx is not None
        assert "Awesome test repository" in ctx
        assert "⭐ 1234" in ctx
        assert "Hello world readme content" in ctx


ADMIN_TEST_KEY = "test-admin-key"


@pytest.fixture
def admin_client():
    """Kod sandbox ucu admin anahtarı olmadan çağrılamaz (güvenlik düzeltmesi)."""
    with patch.object(app_module.admin_manager, "admin_key", ADMIN_TEST_KEY):
        yield TestClient(app)


def test_code_sandbox_requires_admin_key():
    with patch.object(app_module, "CODE_EXECUTION_ENABLED", True):
        client = TestClient(app)
        response = client.post("/api/code/run", json={"code": "print(1)", "language": "python"})
    assert response.status_code == 401


def test_code_sandbox_run_safe(admin_client):
    with patch.object(app_module, "CODE_EXECUTION_ENABLED", True):
        response = admin_client.post(
            "/api/code/run",
            json={"code": "a = 15\nb = 25\nprint(f'Sum is {a + b}')", "language": "python"},
            headers={"X-Admin-Key": ADMIN_TEST_KEY},
        )
    assert response.status_code == 200
    data = response.json()
    assert "Sum is 40" in data.get("output", "")


def test_code_sandbox_reject_forbidden(admin_client):
    with patch.object(app_module, "CODE_EXECUTION_ENABLED", True):
        response = admin_client.post(
            "/api/code/run",
            json={"code": "import os\nos.system('echo hacked')", "language": "python"},
            headers={"X-Admin-Key": ADMIN_TEST_KEY},
        )
    assert response.status_code == 400
    assert "Yasaklı" in response.json().get("detail", "")
