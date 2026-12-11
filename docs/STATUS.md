# Trạng thái dự án (cập nhật 2026-12-11)

Từ 2026-12-11 dự án làm tiếp ở local, không qua LoopForge (m-loop) nữa. File này ghi những gì đã xong, việc đang dở và câu hỏi còn mở.

## Tài liệu

| File | Nội dung |
|---|---|
| [`docs/idea.md`](idea.md) | Bản ý tưởng gốc của chủ dự án |
| [`docs/decisions.md`](decisions.md) | Quyết định đã chốt qua phỏng vấn |
| [`docs/plan.md`](plan.md) | Kế hoạch nhiều phase đã duyệt (bản bổ sung "server chọn được", vòng 3). Kiến trúc, API, danh sách PR theo thứ tự merge, câu hỏi cho chủ dự án |
| [`docs/plan-review.md`](plan-review.md) | Kết quả interrogate vòng 3 của kế hoạch: `pass`, 4 finding không chặn N1–N4 |
| [`docs/design/`](design/) | Thiết kế UI (popup, player, phụ đề, cài đặt) |
| [`docs/tasks/R0.md`](tasks/R0.md) | Việc tiếp theo: PR R0 |

`plan.md` và `plan-review.md` đã được che thông tin mạng riêng vì repo public: tên máy thành `myhost`, tailnet thành `tailnet-example`, IP Tailscale thành `100.64.0.10`, IP LAN thành `10.0.0.20`, thư mục home thành `/home/me`. Ngoài các chỗ đó, nội dung giữ nguyên bản đã duyệt.

Thư mục `prototypes/` (bằng chứng E8–E11 mà kế hoạch trích) chỉ nằm ở máy local, bị `.gitignore`. Kết luận của chúng đã ghi trong `plan.md`.

## Đã xong

- Kế hoạch đã duyệt (requirement #1 và bản bổ sung #3 trên m-loop).
- Thiết kế UI: PR #2, đã merge vào `main`.

## Việc tiếp theo

Thứ tự merge theo kế hoạch: R0 → {S1, S2, S3, S4, S5, S6} → S7 → F1 → F1b → F2 → F3a → F3 → F4 → F5 → F6 → F7 → F8 → F9 → F10 → F11 → F12.

1. **R0**: xem [`docs/tasks/R0.md`](tasks/R0.md). Chưa có code nào; hai lần chạy R0 trên m-loop đã huỷ ở bước analyse.
2. **Spike**, S2 trước (go/no-go). Một số spike cần chủ dự án làm tay: S2 trên Chrome và Edge thật có đăng nhập, S3 và S7 trên máy đích.
3. Bốn finding không chặn của `plan-review.md` cần ghi thành test hoặc tiêu chí khi làm các PR liên quan: N1 (F12), N2 (F1), N3 (F1b, F3, F5), N4 (F1).

## Câu hỏi còn mở

- 13 câu ở mục "Questions for the operator" của [`docs/plan.md`](plan.md). Câu 6 chặn F7. Câu 11 đề xuất sửa dòng 4 của `decisions.md` (server chọn được, không chỉ chạy local).
- Repo đang public nên R0 chỉ dùng fixture phụ đề tổng hợp (xem mục "Chưa chốt" của R0).
