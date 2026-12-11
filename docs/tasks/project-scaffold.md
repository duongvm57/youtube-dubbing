# Khung dự án: `chore(repo): khung extension + server + skill verify`

PR đầu tiên trong [kế hoạch](../plan.md). Mọi PR khác tách nhánh sau khi PR này merge.

Đọc thêm trong `plan.md`, không cần đọc phần khác:

- Mục "Kiến trúc", gồm "Mô hình dữ liệu", "Truy cập server" và "API server v1".
- Mục "PR theo thứ tự merge", tới hết "Tiêu chí xong".

## Nội dung

- Monorepo gồm `extension/` (TypeScript, MV3, esbuild) và `server/` (Python, uv, FastAPI, stub `/v1/health`). CI chạy lint và unit.
- Khai báo type cho mô hình dữ liệu (`CaptionTrack`, `Cue`, ...) và signature của hàm duy nhất chuyển json3 thành `Cue`. Chưa viết logic.
- Skill `verify` của repo, sinh theo skill `create-verification-skill`:
  - Đặt ở `.agents/skills/verify/`, thêm symlink `.devin/skills/verify` giống các skill khác.
  - Launch: server stub, Playwright Chromium nạp extension unpacked, trang fixture giả lập player YouTube.
  - Doctor, Drive, Evidence, Cleanup.
  - Feature map ban đầu: `popup-health`, `player-button`, `server-health`.
  - Launch nhận cờ `--server-url`, để các PR sau chạy cùng kịch bản với server ở địa chỉ khác loopback. Launch đọc token từ thư mục dữ liệu của server.
- Fixture. Repo đang public, nên chỉ dùng json3 tổng hợp:
  - Một json3 tổng hợp nhỏ cho ca biên: cue chồng nhau, event chỉ có `"\n"`, track rỗng 0 byte.
  - Trang fixture "video chuẩn 10 phút" dùng json3 tổng hợp dài 10 phút. PR scheduler lồng tiếng và PR khớp nhịp dùng lại trang này.
  - Không commit `subs.en.json3` của `dQw4w9WgXcQ` (8325 byte, 61 cue) hay track ASR `s_iG9CE55wbtY.en-orig.json3` (1167 event, 584 có chữ). Hai file này chỉ dùng khi repo chuyển private. Lệnh tải bằng `uvx yt-dlp` nằm ở dòng về yt-dlp trong bảng "Bằng chứng đã chạy" của [`archive/plan-before-cleanup.md`](../archive/plan-before-cleanup.md).
  - Spike phụ đề và PR lấy phụ đề thay fixture phụ đề sau.
  - PR này ghi chỗ đặt các fixture mà PR sau tạo: "file audio cục bộ 3 phút" do PR tách nền tạo dưới `server/tests/fixtures/`, "3 track fixture" do PR trần cache tạo trong cùng thư mục.
- Extension đọc URL server qua `ServerEndpoint`. Mặc định là `DEFAULT_SERVER_URL` local.
  - Manifest không khai báo host permission nào cho server.
  - Stub `/v1/health` trả CORS cho Origin `chrome-extension://*` và xử lý `OPTIONS` theo bảng API, nên popup gọi được mà không cần quyền.
  - `/v1/health` không cần token.

## Tiêu chí xong

- Chạy `scripts/verify` từ checkout sạch: server lên ở 127.0.0.1, popup hiện "Server: OK", nút xuất hiện đúng một lần trên trang fixture, trang fixture trả đúng số cue của fixture, ảnh chụp nằm trong `verify-evidence/`.
- Log của stub cho thấy request `/v1/health` của popup mang Origin `chrome-extension://`.
- Manifest không có `host_permissions` trỏ tới server.
- Cleanup chỉ kill PID do verify tạo. Bằng chứng còn lại sau cleanup.
- CI xanh.
- README của skill ghi rõ Edge và YouTube thật phải kiểm tay.

## Khác với kế hoạch gốc

Kế hoạch gốc ghi tiêu chí "trả đúng 61 cue cho `dQw4w9WgXcQ`", dựa trên fixture thật. Repo public nên PR này chỉ dùng fixture tổng hợp, và tiêu chí đổi thành "đúng số cue của fixture". Nếu chủ dự án chuyển repo sang private thì dùng lại fixture thật và tiêu chí 61 cue.
