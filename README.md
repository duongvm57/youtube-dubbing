# youtube-dubbing

Extension Chrome/Edge lồng tiếng Việt trực tiếp cho video YouTube. Giọng đọc dùng VieNeu-TTS chạy trên server local ở máy người dùng.

Dự án đã xong thiết kế và kế hoạch. Làm ở local theo `AGENTS.md` (pstack poteto-mode, skill trong `.agents/skills`).

- Kế hoạch đã duyệt: [`docs/plan.md`](docs/plan.md)
- Thiết kế UI: [`docs/design/`](docs/design/)
- Trạng thái và việc tiếp theo: [`docs/STATUS.md`](docs/STATUS.md)

## Phát triển

### Extension

```sh
cd extension
npm ci
npm run build
npm run lint
npm test
```

### Server

```sh
cd server
uv sync --locked --dev
uv run ruff check .
uv run pytest
uv run python -m dubflow_server
```

Server mặc định nghe ở `http://127.0.0.1:8765`.
