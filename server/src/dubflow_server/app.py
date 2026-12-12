import logging
from urllib.parse import urlsplit

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

SERVER_VERSION = "0.1.0"
EXPOSE_HEADERS = "X-Duration-S, Retry-After"
ALLOW_HEADERS = "authorization, content-type"
ALLOW_METHODS = "GET, PUT, DELETE, OPTIONS"
PREFLIGHT_MAX_AGE = "7200"

logger = logging.getLogger("dubflow_server")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    logger.addHandler(handler)
logger.setLevel(logging.INFO)
logger.propagate = False

app = FastAPI(title="DubFlow server", version=SERVER_VERSION)


def is_chrome_extension_origin(origin: str) -> bool:
    parts = urlsplit(origin)
    return (
        parts.scheme == "chrome-extension"
        and bool(parts.netloc)
        and not parts.path
        and not parts.query
        and not parts.fragment
        and parts.username is None
        and parts.password is None
        and ":" not in parts.netloc
    )


@app.middleware("http")
async def origin_cors_and_request_log(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin is not None and not is_chrome_extension_origin(origin):
        response = JSONResponse(status_code=403, content={"error": "origin_not_allowed"})
    else:
        response = await call_next(request)
        if origin is not None:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Expose-Headers"] = EXPOSE_HEADERS

    logger.info(
        "request method=%s path=%s status=%s origin=%s",
        request.method,
        request.url.path,
        response.status_code,
        origin or "-",
    )
    return response


@app.options("/{full_path:path}", include_in_schema=False)
async def preflight(full_path: str) -> Response:
    return Response(
        status_code=204,
        headers={
            "Access-Control-Allow-Headers": ALLOW_HEADERS,
            "Access-Control-Allow-Methods": ALLOW_METHODS,
            "Access-Control-Max-Age": PREFLIGHT_MAX_AGE,
        },
    )


@app.get("/v1/health")
async def health() -> dict[str, object]:
    return {
        "version": SERVER_VERSION,
        "state": "ready",
        "ttsModel": "stub",
        "sepModel": None,
        "ytdlpVersion": "stub",
        "authModes": ["token"],
    }
