### Tạm dừng an toàn (Pause safely)

**Bạn làm chủ một điểm dừng sạch. Để lại một mốc kiểm tra mà một agent khởi động lạnh có thể nối tiếp được.** Chỉ áp dụng khi được yêu cầu rõ. Khi có "keep going", "going to bed, keep going", hoặc "don't stop", không tạm dừng.

1. Dừng tại ranh giới an toàn. Hoàn tất bước nguyên tử hiện tại hoặc rút lui khỏi nó. Không bắt đầu việc mới, và hủy mọi subagent lồng nhau.
2. Không thực hiện hành động không thể đảo ngược để tạm dừng. Không mở PR và không push trừ khi bạn đã có sẵn trước đó.
3. Lưu bền vững công việc. Commit các chỉnh sửa chưa commit thành một commit `wip:` rõ ràng trên nhánh hiện tại để không mất gì. Nếu cây mã đang hỏng, nêu rõ điều đó trong nội dung commit trong một dòng.
4. Viết ghi chú nối tiếp ngoài ngữ cảnh chat. Ghi lại ý định, bạn đang làm gì, tiến độ và những gì đã xác minh, trạng thái hiện tại, các bước tiếp theo, các file chính và các điểm dễ vướng. Với trigger nén ngữ cảnh, ghi nó vào một file dạng `/tmp/<slug>-resume.md`. Nếu đã có chuỗi show-me-your-work, trỏ tới nó thay vì nhân đôi.

**Reply:** bạn đang ở đâu trong vòng lặp, những gì đã nằm trên đĩa so với vẫn còn trong đầu bạn (đường dẫn, không đổ cả diff), các commit bạn đã tạo và cây mã có sạch hay không, và hành động đầu tiên khi nối tiếp. Đây là một lần tạm dừng, không phải báo cáo cuối cùng.
