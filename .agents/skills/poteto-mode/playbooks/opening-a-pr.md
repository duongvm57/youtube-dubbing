### Mở PR (Opening a PR)

Được gọi ở cuối mọi playbook khác.

Làm việc từ một git worktree tách từ trunk, và giữ các công việc không liên quan ra ngoài. Rebase thành các commit nhỏ, land được. Chạy `/deslop` từ `cursor-team-kit` trên diff trước khi commit.

Tiêu đề: `type(scope): subject`, gọi tên một symbol thật khi có symbol mang thay đổi chính. Nội dung: bản tóm tắt đọc trong một phút dưới 40 dòng với các tiêu đề `##` sau theo đúng thứ tự, bỏ các mục trống: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs` (chỉ các phương án bị loại mà người review sẽ hỏi), `## Blast Radius`, `## Verification`.

Xếp chồng các phần nối tiếp theo nhánh nền. Mở PR ở trạng thái sẵn sàng, qua công cụ PR của lượt chạy với `draft: false`. Khi không có công cụ đó, dùng `gh pr create` không có `--draft`, hoặc `origin pr create --status open` khi CLI của Origin phân giải được repository. Mở PR không bắt đầu một phiên babysit.
