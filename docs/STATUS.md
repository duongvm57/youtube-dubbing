# Trạng thái dự án (cập nhật 2026-12-12)

## Đang làm

[PR khung dự án](tasks/project-scaffold.md) trên `chore/project-scaffold`, đích `local-dev`, đang chờ review độc lập. Popup đọc health từ server stub. Nút player chưa bật lồng tiếng.

Pilot AEL đang mở. [AEL Spec](../.ael/system.k) đã bao phủ extension, server và [Verify](../.agents/skills/verify/README.md). `json3ToCues` mới có chữ ký, chưa có logic chuyển phụ đề.

## Đã xong

- [Plan](plan.md) đã được duyệt. [Product Decisions](decisions.md) ghi các lựa chọn đã chốt.
- [UI Design](design/README.md) đã merge vào `main` qua PR #2.
- `scripts/verify` đạt 9/9 trên Chromium từ checkout sạch. [CI](https://github.com/duongvm57/youtube-dubbing/actions/runs/48918465618) đã chạy cả ba job. Fixture tổng hợp không thay thế kiểm tra trên Edge và YouTube thật.

## Việc tiếp theo

Sau khi merge PR khung, ưu tiên spike phụ đề vì kết quả quyết định có tiếp tục tính năng hay không. Cần chủ dự án kiểm tra phụ đề trên Chrome và Edge thật có đăng nhập, đo model và thử cài trên máy đích.

## Câu hỏi còn mở

Có 13 câu ở mục "Câu hỏi cho chủ dự án" của [`plan.md`](plan.md). Câu "Giới hạn khớp nhịp" chặn PR khớp nhịp. Câu "Phím tắt" chặn PR chế độ chỉ phụ đề. Câu "Sửa decisions.md dòng 4" đề xuất cho phép chọn server, không chỉ chạy local.

Review cuối của kế hoạch để lại bốn điểm không chặn. Mỗi điểm ghi ở đoạn "Chưa chốt" trong mục của PR liên quan trong `plan.md`: API lõi server, Ghép cặp server và Installer.
