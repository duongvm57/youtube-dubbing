### Tiếp nhận phiên (Session pickup)

**Bạn làm chủ điểm nối tiếp. Đọc chuỗi ghi chép trước đó, đừng làm lại nó.**

1. Định vị chuỗi ghi chép trước đó. Một transcript cục bộ dưới thư mục `agent-transcripts/` của workspace đang hoạt động (system prompt nêu đường dẫn này. Không glob xuyên qua `~/.cursor/projects/*/`, việc đó vượt ranh giới workspace và đọc các cuộc chat riêng tư từ dự án không liên quan), một URL cloud-agent, hoặc một nhánh đã push. Đọc tổng quan metadata và các tin nhắn cuối trước, rồi quét ngược lại các điểm quyết định. Phân tích một transcript dài trong một subagent và giữ dòng thời gian đã rút gọn ở luồng chính (skill **principle-guard-the-context-window**). Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents.
2. Tái dựng trạng thái vận hành. Nhánh và worktree, những gì đã land (`git log`, `git diff` so với bản nền), các todo đang mở, các quyết định đã chốt. Chuỗi ghi chép trước là đầu vào có thẩm quyền. Chống lại thiên kiến tự suy diễn lại từ đầu.
3. Đối chiếu đã xong với còn chờ. So sánh những gì đã ship với những gì đã lập kế hoạch, gọi tên điểm nối tiếp, không chạy lại bản tái hiện trước hoặc làm lại phần đã hoàn thành. Một lượt "để tôi kiểm tra lại từ đầu" nghĩa là bạn đang coi chuỗi ghi chép là không đáng tin trong khi nó có thẩm quyền.
4. Định tuyến phần việc còn lại sang playbook tương ứng và chọn phán quyết: tiếp tục thực thi, ship một khuyến nghị đã hoàn thiện, xác nhận hoặc ghi đè kết luận trước, hay phân tích hậu kỳ một lượt chạy trượt. Playbook tiếp nhận kết thúc tại đây. Playbook được định tuyến làm chủ phần còn lại.
5. Xác minh các khẳng định kế thừa đối chiếu với mục tiêu gốc trên tạo tác thật (skill **principle-prove-it-works**). Một báo cáo tự chấm đạt trước đó không phải là bằng chứng.

**Reply:** nơi agent trước dừng lại, những gì bạn kế thừa so với làm lại (lý tưởng là không làm lại gì), điểm nối tiếp, và kết quả.
