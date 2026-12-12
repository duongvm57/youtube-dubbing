FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY extension/package*.json ./
RUN npm ci
COPY extension/scripts/build.mjs scripts/
COPY extension/src src/
RUN npm run build

FROM scratch AS extension
COPY --from=builder /app/dist/ /

FROM python:3.12-slim AS server
COPY --from=ghcr.io/astral-sh/uv:0.13.14 /uv /usr/local/bin/uv
WORKDIR /app
COPY server/pyproject.toml server/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project --no-cache
COPY server/src src/
RUN uv sync --locked --no-dev --no-editable --no-cache
USER 10001:10001
EXPOSE 8765
CMD ["/app/.venv/bin/uvicorn", "dubflow_server.app:app", "--host", "0.0.0.0", "--port", "8765"]
