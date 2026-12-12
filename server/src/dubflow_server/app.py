import logging
import re

from fastapi import FastAPI, Response
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

SERVER_VERSION = "0.1.0"
EXPOSE_HEADERS = "X-Duration-S, Retry-After"
ALLOW_HEADERS = "authorization, content-type"
ALLOW_METHODS = "GET, PUT, DELETE, OPTIONS"
PREFLIGHT_MAX_AGE = "7200"
CHROME_EXTENSION_ORIGIN_PATTERN = re.compile(r"chrome-extension://[a-p]+")

logger = logging.getLogger("dubflow_server")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    logger.addHandler(handler)
logger.setLevel(logging.INFO)
logger.propagate = False


def is_chrome_extension_origin(origin: str) -> bool:
    return CHROME_EXTENSION_ORIGIN_PATTERN.fullmatch(origin) is not None


def header_values(scope: Scope, name: str) -> list[str]:
    encoded_name = name.lower().encode("ascii")
    return [
        value.decode("latin-1")
        for key, value in scope.get("headers", [])
        if key.lower() == encoded_name
    ]


def set_response_header(message: Message, name: str, value: str) -> None:
    raw_headers = message.setdefault("headers", [])
    encoded_name = name.lower().encode("ascii")
    raw_headers[:] = [(key, item) for key, item in raw_headers if key.lower() != encoded_name]
    raw_headers.append((encoded_name, value.encode("ascii")))


class OriginCorsAccessMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        origins = header_values(scope, "origin")
        origin = origins[0] if len(origins) == 1 else None
        allow_cors = origin is not None and is_chrome_extension_origin(origin)
        reject_origin = len(origins) > 1 or (len(origins) == 1 and not allow_cors)
        status_code: int | None = None

        async def send_with_cors(message: Message) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
                if allow_cors and origin is not None:
                    set_response_header(message, "access-control-allow-origin", origin)
                    set_response_header(message, "access-control-expose-headers", EXPOSE_HEADERS)
            await send(message)

        response: Response | None = None
        if reject_origin:
            response = JSONResponse(status_code=403, content={"error": "origin_not_allowed"})
        elif scope["method"] == "OPTIONS":
            response = Response(
                status_code=204,
                headers={
                    "Access-Control-Allow-Headers": ALLOW_HEADERS,
                    "Access-Control-Allow-Methods": ALLOW_METHODS,
                    "Access-Control-Max-Age": PREFLIGHT_MAX_AGE,
                },
            )

        if response is None:
            await self.app(scope, receive, send_with_cors)
        else:
            await response(scope, receive, send_with_cors)

        if len(origins) == 1:
            logged_origin = origins[0]
        elif origins:
            logged_origin = "<multiple>"
        else:
            logged_origin = "-"
        logger.info(
            "request method=%s path=%s status=%s origin=%s",
            scope["method"],
            scope.get("path", ""),
            status_code,
            logged_origin,
        )


api = FastAPI(title="DubFlow server", version=SERVER_VERSION)


@api.get("/v1/health")
async def health() -> dict[str, object]:
    return {
        "version": SERVER_VERSION,
        "state": "ready",
        "ttsModel": "stub",
        "sepModel": None,
        "ytdlpVersion": "stub",
        "authModes": ["token"],
    }


app = OriginCorsAccessMiddleware(api)
