### Vấn đề hiệu năng (Perf issue)

**Bạn làm chủ câu chuyện đo đạc. Lập kế hoạch, review, xác minh các con số.** Gắn mọi bản sửa với một phép đo, đừng đọc mã nguồn thay cho đo đạc.

1. Thu thập một trace nền qua skill điều khiển tương ứng. Kiểm duyệt số nền, và từng con số về sau, bằng skill **benchmark-checklist**.
2. Lần theo mã nguồn để đặt giả thuyết có căn cứ. Đừng tuyên bố trần hiệu năng khi chưa chạy thử trước.
   Thử các nguyên lý hiệu năng theo thứ tự, rẻ nhất trước:
   1. Đừng làm việc đó. Dừng công việc mà không gì dùng tới kết quả của nó thay vì làm nó rẻ hơn.
   2. Làm nó, nhưng đừng làm lại nữa.
   3. Làm nó ít hơn.
   4. Làm nó sau.
   5. Làm nó khi người dùng không nhìn.
   6. Làm nó đồng thời.
   7. Làm nó rẻ hơn.

   Khi một nguyên lý sớm hơn đạt mục tiêu, dừng lại.
3. Lập kế hoạch sửa từ trace. Nếu vượt qua ranh giới hàm, chạy `architect` trước. Ủy thác cài đặt cho một subagent dùng model perf-issue đã cấu hình của bạn (mặc định `claude-opus-5-5-xhigh-fast`). Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents. Review diff. Thu thập trace sau khi sửa.
   Áp dụng skill nguyên tắc **sequence-verifiable-units**, xác minh từng lượt thử trước khi thử lượt tiếp theo.
4. Phân tích và so sánh các tạo tác (JSON sang sqlite, diff). "Chưa kết luận được" hoặc sai bề mặt không phải là pass. Đánh dấu nó.
5. Trích dẫn phép đo trong PR.
6. Chạy **Opening a PR**.

Với việc cải thiện bền bỉ theo một chỉ số thay vì sửa một lần, dùng playbook Hillclimb (`playbooks/hillclimb.md`).

**Reply:** con số nền, con số sau khi sửa, độ chênh, đường dẫn tạo tác.
