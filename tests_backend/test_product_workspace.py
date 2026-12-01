import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from llm_manager.core.product_workspace import (
    ProjectCreateRequest,
    ArtifactCreateRequest,
    WorkspaceSettingsRequest,
    ProjectManager,
    register_product_workspace_routes,
)


def test_project_create_request_validation():
    # Valid model
    req = ProjectCreateRequest(
        name="  Test Projesi  ",
        icon="code",
        color="emerald",
        description="  Açıklama metni  ",
        instructions="  Kod yazarken katı ol  ",
        memory_mode="project"
    )
    assert req.name == "Test Projesi"
    assert req.description == "Açıklama metni"
    assert req.instructions == "Kod yazarken katı ol"
    assert req.memory_mode == "project"

    # Invalid memory mode
    with pytest.raises(ValueError):
        ProjectCreateRequest(name="Test", memory_mode="invalid_mode")


def test_artifact_create_request_validation():
    # Valid artifact
    req = ArtifactCreateRequest(
        title="  Not Başlığı  ",
        content="İçerik buraya yazılır",
        kind="note",
        source_urls=["https://github.com", "not-a-url"]
    )
    assert req.title == "Not Başlığı"
    assert req.kind == "note"
    assert req.source_urls == ["https://github.com"]

    # Invalid kind
    with pytest.raises(ValueError):
        ArtifactCreateRequest(title="Başlık", content="İçerik", kind="invalid_kind")


def test_workspace_settings_request_validation():
    req = WorkspaceSettingsRequest(memory_enabled=True, sync_mode="local_first")
    assert req.sync_mode == "local_first"

    with pytest.raises(ValueError):
        WorkspaceSettingsRequest(sync_mode="invalid_sync")


def test_project_manager_resilience_when_client_fails():
    class DummySessionManager:
        def _client_for(self, token):
            return None

    pm = ProjectManager(DummySessionManager())
    # Should safely return empty list or default dict when DB/client is inaccessible
    assert pm.list_projects("test_user", None) == []
    assert pm.list_artifacts("test_proj", "test_user", None) == []
    settings = pm.get_settings("test_user", None)
    assert settings.get("memory_enabled") is True
    assert settings.get("sync_mode") == "cross_device"


def test_product_workspace_api_routes():
    app = FastAPI()

    class DummySessionManager:
        def user_id_from_token(self, token):
            return "user_123" if token == "valid_token" else None

        def _client_for(self, token):
            return None

    register_product_workspace_routes(app, DummySessionManager(), None)
    client = TestClient(app)

    # Persistent workspace data must never use a shared default identity.
    res = client.get("/api/projects")
    assert res.status_code == 401

    # A verified token remains able to access the workspace.
    res_settings = client.get(
        "/api/workspace/memory-settings",
        headers={"Authorization": "Bearer valid_token"},
    )
    assert res_settings.status_code == 200
    assert "settings" in res_settings.json()
    assert res_settings.json()["settings"]["sync_mode"] == "cross_device"
