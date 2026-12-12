# Trạng thái dự án (cập nhật 2026-12-12)

## Đang làm

Sáu spike song song từ `local-dev`: nguồn audio, phụ đề, model, MV3 gọi server, đồng bộ phát và dịch theo batch. [Spike phụ đề](plan.md#spike-phụ-đề) quyết định có tiếp tục các PR tính năng hay không. Chưa có kết quả trên YouTube thật.

## Đã xong

- [PR #4](https://github.com/duongvm57/youtube-dubbing/pull/4) đã merge vào `local-dev` tại `1bf8864`. Popup đọc health từ server stub. Nút player chưa bật lồng tiếng, `json3ToCues` mới có chữ ký.
- Pilot AEL kết thúc ngày 2026-12-12. [AEL Spec](../.ael/system.k) bao phủ extension, server và [Verify](../.agents/skills/verify/README.md). Mọi thay đổi `.ael/` tiếp theo theo quy trình architect chuẩn.
- [Plan](plan.md) đã được duyệt. [Product Decisions](decisions.md) ghi các lựa chọn đã chốt.
- [UI Design](design/README.md) đã merge vào `main` qua PR #2.
- `scripts/verify` đạt 9/9 trên Chromium từ checkout sạch. [CI](https://github.com/duongvm57/youtube-dubbing/actions/runs/48918465618) đã chạy cả ba job. Fixture tổng hợp không thay thế kiểm tra trên Edge và YouTube thật.

## Việc tiếp theo

Cần chủ dự án kiểm tra phụ đề trên Chrome và Edge thật có đăng nhập, đo nguồn audio từ mạng nhà và thử model trên máy đích. Spike cài và gỡ chờ kết quả chọn model.

## Quyết định và việc chờ

Đã xử lý 13 câu hỏi ngày 2026-12-12 trong [Product Decisions](decisions.md) và [Plan](plan.md). Phím tắt và giới hạn khớp nhịp không còn chặn implementation. Các PR ghi “chờ duyệt” vẫn cần duyệt trước khi merge. Hosted server chưa có URL, bản dev tiếp tục dùng local.

Review cuối của kế hoạch để lại bốn điểm không chặn. Mỗi điểm ghi ở đoạn "Chưa chốt" trong mục của PR liên quan trong `plan.md`: API lõi server, Ghép cặp server và Installer.
