### Sửa lỗi (Bug fix)

**Bạn làm chủ tác vụ này. Lập kế hoạch, review, xác minh.** Ủy thác điều tra và sửa lỗi cho subagent, giữ vai trò điều phối. Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents.

Làm việc khoa học. Mọi dòng mã được ship đều lần ra bằng chứng lúc chạy. Kiểu bọc lót thừa thãi "có thể giúp ích" là giả thuyết, không phải bản sửa. Nó không được ship. Khi bằng chứng bác bỏ một giả thuyết, revert những gì nó đã dẫn tới. Thay đổi nhỏ nhất mà bằng chứng chứng minh được sẽ ship, không hơn.

1. Tự tái hiện lỗi trên bề mặt tương ứng qua skill điều khiển (Non-negotiables), ngay cả khi một quy trình gỡ lỗi hoặc gắn đo đạc bảo hãy nhờ người dùng tái hiện. Chỉ hỏi người dùng khi có lý do cụ thể, được nêu rõ rằng bề mặt điều khiển không thể chạm tới đích, và chỉ sau khi đã đẩy nó đi xa nhất có thể. Nếu lỗi không tái hiện trực tiếp được, tạo tín hiệu kích hoạt, siết điều kiện, hoặc gắn đo đạc cho tới khi nó nổ.
2. Tìm kiếm nhị phân nguyên nhân. Đặt các giả thuyết ứng viên, rồi loại dần cho tới khi còn một giả thuyết trụ lại. Khởi tạo chúng bằng dấu vết của phân hệ bị ảnh hưởng và skill **why** để xem lịch sử hồi quy. Mỗi lượt, chọn nhát cắt loại bỏ được nhiều không gian vấn đề còn lại nhất, lấy bằng chứng lúc chạy, loại trừ. Khi trạng thái chương trình chưa rõ, thêm đo đạc hoặc log rồi đọc khi mã đang chạy. Đừng đoán. Điều khiển các cuộc truy tìm dài hoặc cứng đầu bằng lệnh `/loop` của Cursor. Xác nhận *cơ chế* trụ lại bằng bằng chứng lúc chạy trước bước `architect` ở bước 3 hoặc đợt phân tán `interrogate`.
3. Lập kế hoạch sửa. Nếu vượt qua ranh giới hàm, chạy `architect` trước. Ủy thác cài đặt cho một subagent dùng model bug-fix đã cấu hình của bạn (mặc định `claude-opus-5-5-xhigh-fast`) với phạm vi cụ thể.
4. Xác minh trên cùng bề mặt. Bản tái hiện ban đầu nay đã pass. "Chưa kết luận được" hoặc sai bề mặt không phải là pass. Đánh dấu nó. Unit test chỉ cho thấy hành vi nhánh, không chứng minh vắng mặt lỗi.
5. Sắp xếp các commit sao cho bản tái hiện đang trượt nằm trước bản sửa trong lịch sử git. Xem skill **tdd** cho nhịp viết test trượt trước khi lỗi có đường test cục bộ rẻ. Bỏ qua nếu bài test quá tốn kém, nặng về tích hợp, hoặc không rõ ràng.
   Đây là trường hợp chuẩn mực của skill nguyên tắc **sequence-verifiable-units**, test trượt trước rồi bản sửa chồng lên trên.
6. Chạy **Opening a PR**.

**Reply:** điều gì bị hỏng, nguyên nhân gốc, bản sửa, cách bạn xác minh. Dán nguyên văn đầu ra tái hiện từ trượt sang pass.
