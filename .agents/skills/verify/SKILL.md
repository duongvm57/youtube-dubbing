---
name: verify
description: Kiểm chứng live DubFlow bằng server FastAPI stub, Chromium Playwright persistent context nạp extension unpacked và fixture player YouTube tổng hợp. Dùng khi cần chứng minh popup health, nút player, server health, hoặc khi thay đổi đường chạy extension/server.
disable-model-invocation: true
---

# Verify DubFlow

Skill này điều khiển bản build thật của repo, không dùng UI giả. Fixture YouTube là trang tổng hợp tối thiểu và mọi request `https://www.youtube.com/watch?...` đều được Playwright route về fixture local; không có request nào gọi YouTube thật.

## Launch

Chạy từ gốc repo:

```sh
scripts/verify
```

Lần chạy tự làm các bước sau:

1. `npm ci` cho `.agents/skills/verify` theo `package-lock.json` riêng của skill, rồi cài Chromium bằng `npx playwright install chromium`. CI đặt `DUBFLOW_PLAYWRIGHT_WITH_DEPS=1` để cùng lệnh đó cài thêm system dependency của Chromium; không bật cờ này trên máy người dùng trừ khi muốn Playwright chạy bước cài package hệ điều hành.
2. `npm ci` cho `extension/`, `uv sync --locked` cho `server/`.
3. Khởi động server FastAPI trên `127.0.0.1`: dùng port `8765` nếu rảnh, nếu không chọn một port loopback rảnh. Server chạy với `YD_TTS=fake` trừ khi caller đã đặt `YD_TTS`.
4. Đợi `GET /v1/health` không token trả HTTP 200 và `state` khác `loading`; đây là điều kiện sẵn sàng.
5. Tạo package extension tạm bằng cách copy `extension/manifest.json`, rồi build bằng `npm run build -- --out-dir <package-tạm>/dist` với `DUBFLOW_SERVER_URL` là URL server của lượt chạy.
6. Mở Chromium bằng Playwright persistent context và nạp extension unpacked từ package tạm đó; `extension/dist` mặc định không bị verify ghi đè.
7. Mở `https://www.youtube.com/watch?v=dubflow-fixture-10min`; request này được route tới `.agents/skills/verify/fixtures/player.html`.

Để chạy cùng kịch bản với một server đang chạy sẵn:

```sh
scripts/verify --server-url http://127.0.0.1:8765
```

`--server-url` phải là origin HTTP(S), không path/query/fragment và không credential. Khi cờ này có mặt, verify không khởi động và tuyệt đối không kill server đó. Extension vẫn được build với `DUBFLOW_SERVER_URL` bằng origin này.

Verify đọc token server nếu token đã tồn tại trong thư mục dữ liệu server (`YD_DATA_DIR`, hoặc thư mục data chuẩn của OS). Token chỉ dùng để che secret khỏi log/evidence trong PR khung này; `/v1/health` vẫn được kiểm chứng là không cần token. Không ghi token vào artifact, không in token ra console.

## Doctor

Doctor là kiểm tra chỉ đọc, không cài dependency, không build và không khởi động process:

```sh
scripts/verify doctor --server-url http://127.0.0.1:8765
```

Nếu bỏ `--server-url`, doctor kiểm `http://127.0.0.1:8765`. Doctor trả lời: Node có đủ mới không, manifest/fixture có tồn tại không, và `GET /v1/health` không token có trả HTTP 200 không. Khi verify trông bất thường, chạy doctor trước để phân biệt server chết với lỗi browser/fixture.

## Drive

- Fixture player phải có đúng một `#movie_player` và đúng một `#movie_player .ytp-right-controls`; autoplay nằm ở `#movie_player .ytp-right-controls > .ytp-right-controls-left > button[data-tooltip-target-id="ytp-autonav-toggle-button"]`.
- Nút người dùng phải là `[data-dubflow-player-button]` nằm trong `#movie_player .ytp-right-controls`, xuất hiện đúng một lần và là sibling ngay trước nút autoplay trong `.ytp-right-controls-left`.
- Trang fixture tải track json3 qua `captionTracks[0].baseUrl` trong player response. Verify so sánh số event có chữ với số cue trong `standard-10min.expected.json`, không tự tính `endS`.
- Popup được mở ở `chrome-extension://<extension-id>/<action.default_popup>` sau khi lấy extension id từ service worker thật. Playwright không click được nút action trên toolbar; mở trực tiếp popup page là đường điều khiển được hỗ trợ, nhưng vẫn là HTML popup thật của extension.
- Trạng thái đạt của popup là text chính xác `Server: OK`.
- Với server do verify tự chạy, log phải có `GET /v1/health` với `origin=chrome-extension://<extension-id>` của popup đang kiểm tra.
- Manifest phải không có `host_permissions` và `optional_host_permissions`.

## Evidence

Mỗi lần chạy tạo `verify-evidence/<run-id>/` và giữ lại sau cleanup:

- `summary.md`: bảng pass/fail/skip và mô tả từng kiểm tra.
- `run.json`: metadata run, extension id, server URL, kết quả máy đọc được.
- `fixture-player.png` và `fixture-player.aria.txt`: trạng thái fixture player.
- `popup.png` và `popup.aria.txt`: chỉ có khi manifest đã khai báo popup.
- `server-health.json`: response `/v1/health` không token.
- `server.log`: log server tự chạy, đã che token/credential nếu có.
- `browser-console.log`: console/pageerror của fixture và popup.
- `network.json`: các request YouTube đã fulfill hoặc block; không có request YouTube thật.

Ảnh chụp phải có cả trạng thái cần chứng minh. Không xóa evidence trong cleanup. Không ghi token, Authorization header hay credential vào evidence.

## Cleanup

Cleanup chạy trong `finally`, kể cả khi dependency, browser hoặc một kiểm tra trượt:

- Chỉ gửi `SIGTERM`/`SIGKILL` tới đúng PID server do chính lượt verify spawn.
- Không kill server ngoài khi dùng `--server-url`.
- Đóng Chromium persistent context và xóa browser profile tạm do lượt chạy tạo.
- Xóa package extension tạm cùng `dist` tạm sau khi browser đã đóng.
- Xóa thư mục data tạm của server tự chạy để token/cache tương lai không nằm trong evidence.
- Không xóa `verify-evidence/<run-id>/`.

## Helpers

- `scripts/verify`: entrypoint duy nhất cho agent và CI.
- `.agents/skills/verify/bin/verify.js`: implementation của script verify.
- `.agents/skills/verify/fixtures/player.html`: player fixture tối thiểu.
- `.agents/skills/verify/features/`: feature map được bảo trì; đọc index trước khi thêm hành trình.

## Giới hạn bắt buộc

Chromium + fixture không chứng minh Edge hay YouTube thật. Edge và YouTube thật phải kiểm tay bằng profile trình duyệt có giao diện trên máy người dùng, đặc biệt các nhãn phụ đề và hành vi player chỉ xuất hiện trên YouTube production. Không báo một tính năng đạt end-to-end nếu mới chỉ chạy fixture này.
