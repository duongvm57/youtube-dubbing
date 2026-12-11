### Kế hoạch nhiều pha hoặc nhiều PR

**Bạn làm chủ kế hoạch, không phải mã nguồn. Kế hoạch là danh sách kiểm tra mà một owner chạy từng ô một và người vận hành kiểm toán từ bằng chứng.** Kế hoạch chính là sản phẩm bàn giao. Không cài đặt.

1. Khi thay đổi chỉ gồm một hoặc hai file với hướng tiếp cận hiển nhiên, bỏ qua kế hoạch. Nêu rõ điều đó rồi dừng.
2. Giải quyết các câu hỏi mở bằng prototype trước khi viết, theo `playbooks/prototype.md`. Chỉ hỏi người vận hành về lựa chọn sản phẩm hoặc sở thích mà không lần chạy nào giải quyết được.
3. Viết file kế hoạch. Mở đầu bằng những gì thay đổi, danh sách mã PR theo thứ tự land, và đồ thị phụ thuộc, nêu rõ PR nào độc lập và tách từ trunk, PR nào chờ PR nào, và các file mỗi PR được chạm tới. Sau đó mỗi PR một mục. Một PR là một thay đổi có bằng chứng riêng (skill nguyên tắc **sequence-verifiable-units**). Mỗi mục có các ô kiểm cho thứ nó phụ thuộc vào, các file nó sửa, một thay đổi nó xây dựng, kết quả bạn thấy, và cách xác minh của nó.
4. Chỉ riêng test là chưa đủ để xác minh. Một PR chỉ được xác minh khi cả ba ô unit, live và perf của nó đều được đánh dấu xong. Mỗi ô live điều khiển bề mặt thật bằng một kịch bản cụ thể và một vị từ pass. Ô perf nêu tên chỉ số, đầu dò đo, mức nền trên trunk được đo trước, và con số tính là trượt. Một PR thay đổi tương tác phải chờ người vận hành review trước khi merge.
5. Trả lại đường dẫn file kế hoạch rồi dừng. Việc thực thi chỉ bắt đầu khi có lệnh cho chạy rõ ràng từ người vận hành.

**Reply:** đường dẫn kế hoạch, các mã PR kèm phụ thuộc và tập cần cổng review, và những gì vẫn chưa được chứng minh.
