# DubFlow

DubFlow là extension Chrome và Edge để lồng tiếng Việt cho video YouTube. Bản khung hiện có popup kiểm tra kết nối, nút trên player và server FastAPI trả dữ liệu mẫu. Nút chưa phát giọng và server chưa nạp VieNeu-TTS.

Bản phát hành sẽ dùng hosted server mặc định và cho phép chọn local. Hiện chưa có hosted server, nên hướng dẫn chạy thử dùng server local.

## Tra cứu và cập nhật tài liệu

DubFlow dùng AEL (Agentic Engineering Language) để mô tả kiến trúc và kiểm tra một phần các ràng buộc đó trên mã nguồn. Markdown trả lời những câu hỏi khác, chẳng hạn tính năng nào đang bị chặn hoặc cần kiểm thử gì trước khi merge.

| Bạn cần biết gì? | Đọc và cập nhật ở đâu? |
|---|---|
| Đã xong gì, đang làm gì, vướng ở đâu và tiếp theo làm gì? | [STATUS.md](docs/STATUS.md) ghi cả bốn trạng thái để người mới tiếp quản, không chỉ việc đang làm. |
| Sản phẩm cần làm gì và khi nào một PR được coi là xong? | [Plan](docs/plan.md) ghi yêu cầu, API, thứ tự PR, tiêu chí nghiệm thu và câu hỏi mở. [Product Decisions](docs/decisions.md) ghi những lựa chọn chủ dự án đã chốt. |
| Component nào sở hữu code, được phép phụ thuộc vào đâu và vì sao? | [AEL Spec](.ael/system.k) ghi các ràng buộc kiến trúc và liên kết chúng với code và test qua `impl.Bind`. |
| Giao diện phải trông như thế nào? | [UI Design](docs/design/README.md) có các màn hình mẫu và trạng thái tương tác. |
| Agent phân công, kiểm tra và bàn giao ra sao? | [AGENTS.md](AGENTS.md) hướng dẫn quy trình làm việc. |

Trong giai đoạn pilot, [Plan](docs/plan.md) vẫn là căn cứ cho phần chưa được mô hình hóa trong AEL. Khi một quy tắc đã có trong spec, hãy liên kết đến quy tắc đó thay vì chép lại ở nhiều nơi. Ví dụ, `STATUS.md` chỉ cần ghi tiến độ làm phụ đề. Để biết vì sao hai nguồn phụ đề dùng chung một hàm chuyển đổi, chạy `ael inspect decision.single_json3_converter`.

## Chạy thử

Chọn một trong hai cách dưới đây và chạy lệnh từ gốc repo.

### Dùng Docker

Cần Docker với BuildKit và Compose v2 trở lên. Docker build extension ra máy local và chạy server mẫu trong container. Không cần cài Node.js, Python hay uv trên máy.

```sh
docker build --target extension --output type=local,dest=extension/dist .
docker compose up --build -d --wait
```

Mở [health](http://127.0.0.1:8765/v1/health) để kiểm tra server. Docker chỉ mở cổng 8765 trên loopback của máy chạy Docker. Nếu cổng đang bận, hãy dừng server cũ trước. Xem log bằng `docker compose logs server` và dừng bằng `docker compose down`.

Nạp extension trong Chrome hoặc Edge theo hướng dẫn bên dưới. Khi sửa extension, chạy lại lệnh build rồi tải lại tiện ích trong trình duyệt. Compose chưa chạy model hay các phép đo spike.

### Dùng Node.js và Python

Cần Node.js 24, npm, Python 3.12 và uv.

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

### Nạp extension cho cả hai cách

Mở `chrome://extensions` hoặc `edge://extensions`, bật **Chế độ nhà phát triển** và chọn **Tải tiện ích đã giải nén**. Chọn `extension/`, không chọn `extension/dist/`. Mở popup DubFlow và kiểm tra dòng `Server: OK`. Nếu chạy bằng Python, dừng server bằng `Ctrl+C`.

## Kiểm tra end-to-end

Chạy `scripts/verify` từ gốc repo. Lệnh tự cài dependency, chạy server stub và nạp extension vào Chromium của Playwright. Xem ảnh popup, player và log trong `verify-evidence/`. Để kiểm tra server đang chạy, dùng `scripts/verify --server-url http://127.0.0.1:8765`.

[Verify](.agents/skills/verify/README.md) dùng fixture tổng hợp. Edge và YouTube thật vẫn cần kiểm tra thủ công.

## Thay đổi mã nguồn

Khi mới clone, cài AEL và bật hook của repo một lần.

```sh
npm install -g @0xff-ai/ael@0.1.0
git config core.hooksPath .githooks
ael map
```

Trước khi sửa, xem contract của file, ví dụ `ael contract extension/src/content/player-button.ts`.

Sau khi sửa, chạy cả kiểm tra kiến trúc và test hành vi. `ael check` xác nhận các tham chiếu tới test, không chạy test thay bạn.

```sh
ael check --strict --depth
npm --prefix extension run lint
npm --prefix extension test
uv run --project server --locked ruff check server
uv run --project server --locked pytest server/tests
```

Hook pre-commit kiểm tra phần đã stage bằng `check_doc_codes`, `check_public_safety` và AEL. Nếu cần đổi spec hoặc cập nhật [lock](.ael/ael.lock), xem `ael doc workflow` và xin architect duyệt thay đổi. Không bỏ qua hook.
