from fastapi.testclient import TestClient

from dubflow_server.app import app

client = TestClient(app)


def test_health_shape():
    response = client.get("/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "version": "0.1.0",
        "state": "ready",
        "ttsModel": "stub",
        "sepModel": None,
        "ytdlpVersion": "stub",
        "authModes": ["token"],
    }
