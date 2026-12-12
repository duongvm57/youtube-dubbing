import asyncio

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from dubflow_server.app import OriginCorsAccessMiddleware, app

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


INVALID_EXTENSION_ORIGINS = [
    "chrome-extension://[",
    "chrome-extension://abc def",
    "chrome-extension://abc,chrome-extension://abc",
    "chrome-extension://abc#",
    "chrome-extension://abc?",
    "chrome-extension://abc/",
    "chrome-extension://ABC",
    "chrome-extension://abc:443",
    "chrome-extension://",
]


@pytest.mark.parametrize("origin", INVALID_EXTENSION_ORIGINS)
def test_invalid_extension_origin_gets_403_without_cors_on_health(origin):
    response = client.get("/v1/health", headers={"Origin": origin})

    assert response.status_code == 403
    assert_no_cors(response)


@pytest.mark.parametrize("origin", INVALID_EXTENSION_ORIGINS)
def test_invalid_extension_origin_options_gets_403_without_cors(origin):
    response = client.options("/v1/health", headers={"Origin": origin})

    assert response.status_code == 403
    assert_no_cors(response)


def test_multiple_origin_headers_get_403_without_cors_on_health():
    response = client.get(
        "/v1/health",
        headers=[("Origin", EXTENSION_ORIGIN), ("Origin", EXTENSION_ORIGIN)],
    )

    assert response.status_code == 403
    assert_no_cors(response)


def test_multiple_origin_headers_options_get_403_without_cors():
    response = client.options(
        "/v1/health",
        headers=[("Origin", EXTENSION_ORIGIN), ("Origin", EXTENSION_ORIGIN)],
    )

    assert response.status_code == 403
    assert_no_cors(response)


async def simple_asgi_app(scope, receive, send):
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b"{}"})


def raw_response_start(method, headers):
    async def call():
        messages = []

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(message):
            messages.append(message)

        scope = {"type": "http", "method": method, "path": "/v1/health", "headers": headers}
        await OriginCorsAccessMiddleware(simple_asgi_app)(scope, receive, send)
        return messages[0]

    return asyncio.run(call())


@pytest.mark.parametrize("method", ["GET", "OPTIONS"])
def test_duplicate_origin_headers_are_rejected_at_asgi_boundary(method):
    response = raw_response_start(
        method,
        [(b"origin", EXTENSION_ORIGIN.encode("ascii")), (b"Origin", EXTENSION_ORIGIN.encode("ascii"))],
    )

    assert response["status"] == 403
    assert not any(key.lower().startswith(b"access-control-") for key, _value in response["headers"])


def test_health_without_origin_is_allowed():
    response = client.get("/v1/health")

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


def test_chrome_extension_origin_gets_cors_on_unknown_route():
    response = client.get("/v1/not-implemented", headers={"Origin": EXTENSION_ORIGIN})

    assert response.status_code == 404
    assert response.headers["access-control-allow-origin"] == EXTENSION_ORIGIN
    assert "X-Duration-S" in response.headers["access-control-expose-headers"]
    assert "Retry-After" in response.headers["access-control-expose-headers"]


def test_chrome_extension_origin_gets_cors_on_500_from_outer_wrapper():
    broken_api = FastAPI()

    @broken_api.get("/boom")
    async def boom():
        raise RuntimeError("synthetic test failure")

    broken_client = TestClient(OriginCorsAccessMiddleware(broken_api), raise_server_exceptions=False)
    response = broken_client.get("/boom", headers={"Origin": EXTENSION_ORIGIN})

    assert response.status_code == 500
    assert response.headers["access-control-allow-origin"] == EXTENSION_ORIGIN
    assert "X-Duration-S" in response.headers["access-control-expose-headers"]
    assert "Retry-After" in response.headers["access-control-expose-headers"]
