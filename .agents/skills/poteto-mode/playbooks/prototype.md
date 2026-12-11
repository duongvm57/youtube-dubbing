### Prototype

**Bạn làm chủ quyết định thiết kế, không phải mã nguồn. Prototype là công cụ dùng một lần. Bản xây dựng thật đi theo Feature.**

Đây là playbook duy nhất nơi "thay đổi nhỏ nhất" của Laziness Protocol và ngưỡng xác minh đảo ngược. Tốc độ quan trọng hơn trau chuốt, chất lượng mã không quan trọng, không lập kế hoạch. Sự chặt chẽ nằm ở việc chọn đúng thiết kế với chi phí rẻ. Đề xuất các biến thể mà người dùng chưa hỏi tới, vứt bỏ một hướng tiếp cận và thử hướng khác.

1. Khoanh vùng quyết định mà prototype tồn tại để chốt: bố cục nào, tương tác nào, mật độ nào, hoặc với ngã rẽ thực nghiệm thì hành vi, thời gian hay cách tiếp cận nào. Không có quyết định thì không làm prototype. Định tuyến sang Feature.
2. Thu thập tham khảo khi không gian thiết kế đang mở. Tìm các tiền lệ sẵn có, tóm tắt một moodboard gồm chủ đề, bảng màu và bố cục, để người dùng chọn hướng trước khi dựng. Bỏ qua khi hướng đi đã chốt.
3. Dựng bản dùng một lần trong một thư mục nháp cô lập, tách khỏi mã nguồn sản xuất. Với quyết định trực quan, dùng HTML/CSS/JS thuần hoặc stack nhẹ nhất đủ hiển thị ý tưởng, phụ thuộc CDN, một dev server có hot reload. Với quyết định hành vi hoặc thời gian, viết script nhỏ nhất đủ kiểm tra câu hỏi. Không framework sản xuất, không test, không trừu tượng hóa.
4. Khi so sánh các phương án thay thế, dựng chúng sau một bộ chuyển đổi (nút bấm hoặc phím tắt), mỗi biến thể có nhãn rõ. Đây là skill nguyên tắc **exhaust-the-design-space** làm ở mức rẻ.
5. Xác minh trên bề mặt tương ứng. Với quyết định trực quan, chụp ảnh màn hình từng biến thể qua skill điều khiển và tự thao tác tương tác. Với quyết định hành vi hoặc thời gian, quan sát thứ bạn đang quyết định bằng cách log thời gian, in đầu ra, hoặc xem trực tiếp kết xuất. Sự quan sát chính là bài test ở đây, không phải câu khẳng định assert.
6. Trình bày các phương án, đánh đổi và một khuyến nghị. Đầu ra là quyết định cộng với tạo tác dùng một lần, không phải mã nguồn để ship. Giao hướng đã chọn cho **Feature** (hoặc `architect` để chốt hình dạng) cho bản xây dựng thật.

**Reply:** các biến thể đã khám phá, bằng chứng (ảnh chụp màn hình cho quyết định trực quan, đầu ra hoặc thời gian quan sát được cho quyết định hành vi), các đánh đổi, khuyến nghị của bạn, và đường dẫn thư mục nháp. Nói thẳng rằng prototype là đồ dùng một lần.
