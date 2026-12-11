---
name: tdd
description: "Chỉ dùng khi người dùng yêu cầu rõ TDD, một bài test trượt, hoặc một bài test hồi quy, HOẶC khi lỗi có một mục tiêu test cục bộ rẻ và rõ ràng. Bỏ qua khi đường test không rõ, tốn kém, nặng về tích hợp, hoặc không được yêu cầu."
disable-model-invocation: true
---

# TDD Bug Fix

Khi sửa một lỗi có đường test rõ ràng và rẻ, hãy biến hành vi hỏng thành mã thực thi được trước khi sửa mã sản xuất. Mục tiêu là một bài test hồi quy tập trung trượt trước khi sửa và pass sau khi sửa.

Không ép viết test khi nó không thực tế. Nếu bài test khả dụng đòi hỏi dựng bộ kiểm thử rộng, mock mong manh, hạ tầng đầu cuối chậm, trạng thái chỉ có trên sản xuất, các bước tái hiện mơ hồ, hoặc khuấy động lượng lớn fixture không liên quan, hãy bỏ qua việc thêm test mới và dùng bước xác minh hữu ích gần nhất thay thế.

## Workflow

1. **Hiểu rõ lỗi.** Xác định hành vi mong muốn, hành vi hiện tại, đường chạy bị ảnh hưởng, và bản tái hiện quan sát được nhỏ nhất.
2. **Chọn bước kiểm tra thực thi được hẹp nhất.** Ưu tiên bài test đơn vị, component, tích hợp hoặc hồi quy gần nhất vốn đã được dùng cho đường mã đó. Nếu không có đường test thực tế nào rõ ràng, đừng tạo một cái từ con số không chỉ để chiều theo quy trình.
3. **Viết bài test trượt trước.** Thêm bài test tập trung nhỏ nhất đáng lẽ đã bắt được lỗi. Bài test phải mã hóa hành vi mong muốn, không phản chiếu cài đặt hiện tại.
4. **Chạy bài test mới trước khi sửa.** Xác nhận nó trượt vì đúng lý do dự kiến. Nếu nó pass hoặc trượt vì lý do không liên quan, sửa lại bài test hoặc bản tái hiện trước khi sửa cài đặt.
5. **Sửa lỗi.** Thực hiện thay đổi mã sản xuất nhỏ nhất đáp ứng hành vi mong muốn đồng thời giữ nguyên các hợp đồng lân cận.
6. **Chạy lại bài test hồi quy.** Xác nhận bài test nay đã pass.

## If a Failing Test Is Impractical

Dùng bước kiểm tra hồi quy thực thi được gần nhất thay thế: một script nhắm trúng đích, lệnh tái hiện thủ công, tự động hóa trình duyệt, so sánh snapshot, kiểm tra log, hoặc kiểm tra tích hợp tập trung.

Thà không thêm test mới còn hơn viết một bài test tồi. Một bài test tồi là bài test chủ yếu kiểm thử mock, mã hóa chi tiết cài đặt hiện tại, phụ thuộc thời gian hay trạng thái toàn cục không liên quan, cần hạ tầng tốn kém cho một bản sửa nhỏ, hoặc sẽ bị xóa ngay sau khi chứng minh bản sửa.

## Guardrails

- Không sửa bài test chỉ để khớp với một cài đặt sai.
- Không làm yếu các câu khẳng định (assertion) hiện có trừ khi hành vi kỳ vọng thực sự đã đổi và lý do rõ ràng.
- Giữ bài test hồi quy tập trung vào lỗi. Tránh xáo trộn fixture diện rộng hoặc mở rộng độ phủ không liên quan.
- Nếu lỗi bị chập chờn, làm bài test tất định hết mức có thể và ghi chú tín hiệu đang được khóa chặt.
- Nếu lỗi phơi bày một lớp lỗi rộng hơn, trước hết land đường hồi quy tập trung, rồi cân nhắc độ phủ anh em bổ sung.

## Final Response

Báo cáo bằng chứng, không chỉ kết quả:

- Nêu tên bài test hoặc bước kiểm tra thực thi được trượt trước khi sửa và lỗi nó sinh ra.
- Nêu tên lượt chạy test pass sau khi sửa cùng mọi xác thực lân cận đã thực hiện.
- Nếu không thể trình diễn bằng chứng trượt trước khi sửa, nêu rõ lý do và mô tả bước kiểm tra hồi quy gần nhất đã dùng thay thế.
