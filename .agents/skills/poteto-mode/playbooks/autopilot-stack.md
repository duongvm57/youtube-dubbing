### Autopilot-stack

Chạy playbook Autopilot-full, nhưng không merge.

1. **Thay cho bước 5, dừng ở trạng thái đã xác minh.** Dừng khi từng PR đã được xác minh và xanh tại head hiện tại của nó, rồi bàn giao các PR cho người vận hành. Sau khi bàn giao, không ai push nếu không có lệnh cho phép của người vận hành. Mọi prompt ở mỗi nhịp loop đều nêu tên file này, để mỗi nhịp đều thấy quy tắc không merge.
2. **Chỉ xếp chồng một PR khi nó xây trên một PR khác.** Đây là ngoại lệ duy nhất của bước 3. Đặt nhánh nền của PR là nhánh của PR kia thay cho trunk, theo `playbooks/opening-a-pr.md`. Thay cho việc rebase lên trunk ở bước 2, mỗi PR rebase lên nhánh của PR cha, và PR gốc của stack rebase lên trunk. Một head mới trên PR bên dưới sẽ xếp chồng lại các PR phía trên nó, và một PR có `git patch-id` không đổi sau khi xếp chồng lại thì giữ nguyên phán quyết của nó.

**Reply:** liệt kê từng PR kèm phán quyết của nó, thay cho danh sách đã merge.
