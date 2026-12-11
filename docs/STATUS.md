# Trạng thái dự án (cập nhật 2026-12-11)

Dự án làm ở local từ 2026-12-11. Chưa có code.

## Tài liệu

| File | Nội dung |
|---|---|
| [`plan.md`](plan.md) | Kế hoạch đã duyệt: kiến trúc, API, mô hình dữ liệu, PR theo thứ tự merge, câu hỏi cho chủ dự án |
| [`decisions.md`](decisions.md) | Quyết định của chủ dự án |
| [`tasks/project-scaffold.md`](tasks/project-scaffold.md) | Việc tiếp theo: PR khung dự án |
| [`design/`](design/) | Thiết kế UI: popup, player, phụ đề, cài đặt |
| [`archive/`](archive/README.md) | Ý tưởng gốc, bằng chứng, review và lịch sử của kế hoạch. Không cần đọc để làm PR. |

## Đã xong

- Kế hoạch đã duyệt.
- Thiết kế UI, PR #2, đã merge vào `main`.

## Việc tiếp theo

1. PR khung dự án: [`tasks/project-scaffold.md`](tasks/project-scaffold.md).
2. Các spike, spike phụ đề trước vì nó quyết định làm hay không. Chủ dự án làm tay một số phần: spike phụ đề trên Chrome và Edge thật có đăng nhập, spike model và spike cài trên máy đích.

## Câu hỏi còn mở

Có 13 câu ở mục "Câu hỏi cho chủ dự án" của [`plan.md`](plan.md). Câu "Giới hạn khớp nhịp" chặn PR khớp nhịp. Câu "Phím tắt" chặn PR chế độ chỉ phụ đề. Câu "Sửa decisions.md dòng 4" đề xuất cho phép chọn server, không chỉ chạy local.

Review cuối của kế hoạch để lại bốn điểm không chặn. Mỗi điểm ghi ở đoạn "Chưa chốt" trong mục của PR liên quan trong `plan.md`: API lõi server, Ghép cặp server và Installer.
