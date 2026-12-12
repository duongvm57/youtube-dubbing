# DubFlow

DubFlow là extension Chrome và Edge để lồng tiếng Việt cho video YouTube. Bản khung hiện có popup kiểm tra kết nối, nút trên player và server FastAPI trả dữ liệu mẫu. Nút chưa phát giọng và server chưa nạp VieNeu-TTS.

[Tiến độ](docs/STATUS.md) · [Kế hoạch và API](docs/plan.md) · [Thiết kế UI](docs/design/README.md) · [Quy trình agent](AGENTS.md)

## Chạy thử

Các lệnh dưới đây chạy từ gốc repo với Node.js 24, npm, Python 3.12 và uv.

Khởi động server trong terminal thứ nhất. `GET http://127.0.0.1:8765/v1/health` không cần token.

```sh
uv sync --project server --locked --dev
uv run --project server --locked python -m dubflow_server
```

Build extension trong terminal thứ hai.

```sh
npm --prefix extension ci
npm --prefix extension run build
```

Mở `chrome://extensions` hoặc `edge://extensions`, bật **Chế độ nhà phát triển** và chọn **Tải tiện ích đã giải nén**. Chọn `extension/`, không chọn `extension/dist/`. Mở popup DubFlow và kiểm tra dòng `Server: OK`. Dừng server bằng `Ctrl+C`.

## Thay đổi mã nguồn

Khi mới clone, cài AEL và bật hook của repo một lần.

```sh
npm install -g @0xff-ai/ael@0.1.0
git config core.hooksPath .githooks
ael map
```

[Spec AEL](.ael/system.k) ghi component nào sở hữu mã, những phụ thuộc bị cấm và các quyết định kiến trúc. Trước khi sửa, xem contract của file, ví dụ `ael contract extension/src/content/player-button.ts`. Để biết lý do của một quyết định, chạy `ael inspect decision.single_json3_converter`.

Sau khi sửa, chạy cả kiểm tra kiến trúc và test hành vi. `ael check` xác nhận các tham chiếu tới test, không chạy test thay bạn.

```sh
ael check --strict --depth
npm --prefix extension run lint
npm --prefix extension test
uv run --project server --locked ruff check server
uv run --project server --locked pytest server/tests
```

Hook pre-commit kiểm tra phần đã stage bằng `check_doc_codes`, `check_public_safety` và AEL. Nếu cần đổi spec hoặc cập nhật [lock](.ael/ael.lock), xem `ael doc workflow` và xin architect duyệt thay đổi. Không bỏ qua hook.
