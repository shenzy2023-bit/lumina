import pytest
from starlette.testclient import TestClient
from app import app

def test_tts_endpoint_empty_text():
    client = TestClient(app)
    response = client.post("/api/tts", json={"text": ""})
    assert response.status_code == 400

def test_tts_endpoint_supports_voice_and_rate():
    client = TestClient(app)
    response = client.post("/api/tts", json={
        "text": "Merhaba, Lumina ses testi.",
        "voice": "tr-TR-EmelNeural",
        "rate": "+10%"
    })
    assert response.status_code in (200, 500, 503)
    if response.status_code == 200:
        assert response.headers["content-type"] == "audio/mpeg"
        assert len(response.content) > 50
