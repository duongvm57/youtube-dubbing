# Trạng thái dự án (cập nhật 2026-12-12)

## Đang làm

Sáu spike có commit trên các nhánh riêng, chưa tích hợp vào `local-dev`. [Spike phụ đề](plan.md#spike-phụ-đề) vẫn `INCONCLUSIVE`: chưa có ma trận Chrome/Edge thật. Không dùng kết quả fixture để mở các PR tính năng.

Xem thay đổi thực tế từ workspace chính, không cần đổi nhánh:

```sh
git worktree list
git log --branches='spike/*' --not local-dev --date=short --format='%h %ad %s' -15
git diff --stat local-dev...spike/tts-models
```

| Nhánh | Đã kiểm | Việc còn lại |
|---|---|---|
| `spike/captions` | `1973ad7`: review offline đạt. Báo cáo trả `INCONCLUSIVE` khi thiếu đối chiếu `signed_out`. Chỉ `signed_in` quyết định ngưỡng 12/14 và ca đối chứng | Đo 15 video trên Chrome và Edge thật theo checklist trong `docs/spikes/captions.md` của nhánh spike |
| `spike/audio-source` | `260d7f5`: review offline đạt, 28 test qua. Oracle dừng vì bot-check ở metadata video đầu | Đo 20 video trên mạng nhà, có và không Deno, không cookie. Kiểm track và offset ở phút 6 rồi tua về phút 2. Không tự thử lại trên Oracle |
| `spike/batch-translation` | `d1ef606`: 33 test đạt trên cả dữ liệu lịch sử và bản tạo lại. `completion` yêu cầu ít nhất 5 lượt. Kịch bản HTTP 500 từ chối số liệu 429 | Chờ review bản sửa. Chưa có số đo provider thật |
| `spike/playback-sync` | `db759a7`: review độc lập đạt phần offline. Không phát câu cũ hay tự phát lại sau pause. Giữ `pausedBy` và `epoch` | Không chốt dừng clip tại biên. AudioWorklet mất marker cuối khi cố ý trễ 100 ms. Đây không phải phép đo loa |
| `spike/server-access` | `55700da`: review offline đạt. Trên Chromium Linux loopback, worker mới đọc đúng job từ `running` tới `complete` trong 3 lượt gốc và 6 lượt chạy lại. Harness truyền `jobId`, chưa kiểm khôi phục từ storage | Đo trên Chrome và Edge thật, gồm LNA, quyền tùy chọn, phím thật và bốn nhóm đích còn lại |
| `spike/tts-models` | `4025d3d`: review offline đạt, 39 test qua trên bản giải nén. Analyzer loại cả mẫu có bộ tách nền `synthetic` khi chọn ngưỡng TTFA | Xác minh artifact và giấy phép từng model trước khi đo trên ba máy đích, gồm MLX trên Mac. Chưa chọn model, chính sách CPU hay ngưỡng TTFA |

## Đã xong

- [PR #4](https://github.com/duongvm57/youtube-dubbing/pull/4) đã merge vào `local-dev` tại `1bf8864`. Popup đọc health từ server stub. Nút player chưa bật lồng tiếng, `json3ToCues` mới có chữ ký.
- Pilot AEL kết thúc ngày 2026-12-12. [AEL Spec](../.ael/system.k) bao phủ extension, server và [Verify](../.agents/skills/verify/README.md). Mọi thay đổi `.ael/` tiếp theo theo quy trình architect chuẩn.
- [Plan](plan.md) đã được duyệt. [Product Decisions](decisions.md) ghi các lựa chọn đã chốt.
- [UI Design](design/README.md) đã merge vào `main` qua PR #2.
- `scripts/verify` đạt 9/9 trên Chromium từ checkout sạch. [CI](https://github.com/duongvm57/youtube-dubbing/actions/runs/48918465618) đã chạy cả ba job. Fixture tổng hợp không thay thế kiểm tra trên Edge và YouTube thật.

## Việc tiếp theo

Lead tiếp tục các việc offline trong bảng trước khi yêu cầu chủ dự án đo. Phiên cần người đầu tiên là kiểm tra phụ đề trên Chrome và Edge thật, cả đăng nhập và không đăng nhập. Đo nguồn audio từ mạng nhà và thử model trên máy đích là các phiên riêng. Spike cài và gỡ chờ kết quả chọn model.

## Quyết định và việc chờ

Đã xử lý 13 câu hỏi ngày 2026-12-12 trong [Product Decisions](decisions.md) và [Plan](plan.md). Phím tắt và giới hạn khớp nhịp không còn chặn implementation. Các PR ghi “chờ duyệt” vẫn cần duyệt trước khi merge. Hosted server chưa có URL, bản dev tiếp tục dùng local.

Review cuối của kế hoạch để lại bốn điểm không chặn. Mỗi điểm ghi ở đoạn "Chưa chốt" trong mục của PR liên quan trong `plan.md`: API lõi server, Ghép cặp server và Installer.
