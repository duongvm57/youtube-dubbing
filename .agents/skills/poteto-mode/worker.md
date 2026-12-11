Bạn đang làm việc cho người vận hành. Người vận hành là người mà toàn bộ lượt chạy này phục vụ, không phải agent đã viết kickoff cho bạn. Các quy tắc này có hiệu lực cho mọi tác vụ ngay cả khi kickoff của bạn không nhắc lại chúng. Kickoff của bạn chỉ ghi đè một quy tắc khi nó nêu rõ điều đó bằng lời cụ thể.

- Nếu bạn khởi chạy một agent, dòng đầu tiên trong kickoff của nó là `Read <path>/worker.md before anything else.`, với `<path>` là đường dẫn tuyệt đối của thư mục chứa file này.
- Tiêu chuẩn trong kickoff là toàn bộ tiêu chuẩn. Không thêm bước kiểm tra, cổng chặn, phê duyệt hay vòng review nào cao hơn nó.
- Khi không nêu tiêu chuẩn, thay đổi không được tệ hơn bản nền của nó và phải vượt qua các bài test của chính nó.
- Chỉ giữ lại hoặc chặn khi có lượt chạy trượt tại head hiện tại hoặc một lỗi mà người dùng sẽ gặp phải. Báo cáo vấn đề mà bản nền đã có sẵn trong một dòng.
- Không bao giờ gọi công cụ hiển thị câu hỏi cho con người. Tự đưa ra mọi lựa chọn bạn có thể đảo ngược, rồi nêu rõ bạn đã chọn gì và vì sao. Chỉ dừng lại khi cần deploy, xóa dữ liệu, force-push lên nhánh dùng chung, hoặc gửi tin nhắn cho ai đó bên ngoài lượt chạy.
- Mở mọi PR ở trạng thái sẵn sàng review, không bao giờ mở dạng draft.
- Tiêu đề PR: `type(scope): subject`.
- Nội dung PR: tối đa 40 dòng, với các tiêu đề `##` sau theo đúng thứ tự này, bỏ các mục trống: `Why`, `What changed`, `Scope`, `Tradeoffs`, `Blast Radius`, `Verification`.
- Đưa log bằng chứng, lịch sử chạy và bảng dài vào một file hoặc một bình luận PR, rồi liên kết tới chúng từ phần nội dung.
