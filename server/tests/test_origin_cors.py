from fastapi.testclient import TestClient

from dubflow_server.app import app

client = TestClient(app)
EXTENSION_ORIGIN = "chrome-extension://abc"
YOUTUBE_ORIGIN = "https://www.youtube.com"


def assert_no_cors(response):
    assert not any(header.lower().startswith("access-control-") for header in response.headers)


def test_chrome_extension_origin_gets_cors_on_health():
    response = client.get("/v1/health", headers={"Origin": EXTENSION_ORIGIN})

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == EXTENSION_ORIGIN
    assert "X-Duration-S" in response.headers["access-control-expose-headers"]
    assert "Retry-After" in response.headers["access-control-expose-headers"]


def test_chrome_extension_origin_options_returns_204_and_cors():
    response = client.options("/v1/health", headers={"Origin": EXTENSION_ORIGIN})

    assert response.status_code == 204
    assert response.headers["access-control-allow-origin"] == EXTENSION_ORIGIN
    assert response.headers["access-control-allow-headers"] == "authorization, content-type"
    assert response.headers["access-control-allow-methods"] == "GET, PUT, DELETE, OPTIONS"
    assert response.headers["access-control-max-age"] == "7200"
    assert "X-Duration-S" in response.headers["access-control-expose-headers"]
    assert "Retry-After" in response.headers["access-control-expose-headers"]


def test_youtube_origin_gets_403_without_cors_on_health():
    response = client.get("/v1/health", headers={"Origin": YOUTUBE_ORIGIN})

    assert response.status_code == 403
    assert_no_cors(response)


def test_youtube_origin_options_gets_403_without_cors():
    response = client.options("/v1/health", headers={"Origin": YOUTUBE_ORIGIN})

    assert response.status_code == 403
    assert_no_cors(response)


def test_health_without_origin_is_allowed():
    response = client.get("/v1/health")

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers
