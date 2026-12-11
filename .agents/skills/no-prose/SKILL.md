---
name: no-prose
description: "Kiểm toán văn xuôi phi cấu trúc dành cho agent, thay thế các quy tắc cưỡng chế được bằng mã nguồn, kiểu, lint và test, rồi cắt tỉa phần văn bản còn lại bằng thí nghiệm cắt bỏ mù. Dùng cho /no-prose."
disable-model-invocation: true
---

# No prose

Kiểm toán văn bản phi cấu trúc dành cho agent trong phạm vi, thay thế các quy tắc cưỡng chế được bằng mã chạy được, kiểu, lint hoặc test, và chỉ giữ lại văn xuôi chứng minh được giá trị của nó qua thí nghiệm cắt bỏ mù.

Phạm vi mặc định là thư mục gốc của repository, hoặc các thư mục và file mà người gọi nêu tên.

## 1. Kiểm kê và phân loại

Liệt kê mọi file phi cấu trúc dành cho agent trong phạm vi, bao gồm `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/**`, `.cursor/skills/**`, và các tài liệu kiến trúc hoặc đặc tả. Với kiểm toán nhiều file, ghi lại kích thước byte của từng file và tổng byte trước và sau chỉnh sửa. Phân loại từng khẳng định riêng lẻ, không chỉ toàn bộ file, vào các nhóm: lặp lại mã hoặc kiểu, cưỡng chế được bằng cơ chế máy, hoặc quyết định phán đoán không thể rút gọn.

## 2. Cưỡng chế trước và xóa văn xuôi chết

Áp dụng skill **principle-encode-lessons-in-structure** trước khi cắt bỏ bất kỳ đoạn văn xuôi nào.

1. Xóa các khẳng định chỉ nhắc lại mã, kiểu, script trong package, hoặc quy tắc mà linter hay trình biên dịch hiện có đã cưỡng chế.
2. Chuyển đổi các khẳng định cưỡng chế được bằng cơ chế máy còn lại trong phạm vi thành kiểu, API định kiểu, lint có thông báo lỗi nêu rõ thứ thay thế, hoặc test. Xác minh mỗi kiểm tra mới đều trượt trên một vi phạm thật, rồi xóa hoàn toàn đoạn văn xuôi đã được thay thế. Không bao giờ để lại văn xuôi trùng lặp bên cạnh kiểm tra.
3. Không bao giờ xóa một quy tắc vận hành, lúc chạy hoặc bảo mật dựa trên phác thảo phỏng đoán cho đoạn mã bạn chưa kiểm tra hoặc sửa. Giữ các rào chắn vận hành, rủi ro và chính sách cho tới khi mã cưỡng chế thật tồn tại và vượt qua xác minh.
4. Thu gọn các file gốc luôn bật như `AGENTS.md` và `CLAUDE.md` xuống những mục súc tích còn trụ lại mà kiểm tra máy không thể bắt được. Đặt các phán đoán đặc thù theo tác vụ vào skill nạp theo nhu cầu hoặc quy tắc theo phạm vi đường dẫn thay vì đẩy chúng vào file gốc luôn bật.

Nếu không còn văn xuôi nào trụ lại sau Bước 2, hoặc nếu bạn đang xem xét một file ngắn duy nhất mà các mục trụ lại chỉ là vài rào chắn vận hành hay chính sách súc tích không mã hóa được, dừng tại đây và trả lời ngắn gọn mà không thêm mục cắt bỏ hay nghi thức đếm byte. Khi người gọi chỉ yêu cầu kiểm toán và đã cắt tỉa qua nhiều tài liệu, kết thúc bằng một con trỏ bước tiếp theo ngắn gọn tới Bước 3 cho phần văn xuôi còn trụ lại thay vì độn câu trả lời bằng một kế hoạch chưa chạy.

## 3. Chạy eval cắt bỏ mù trên phần văn xuôi còn trụ lại

Theo [Eval playbook](../poteto-mode/playbooks/eval.md) của skill **poteto-mode** về vệ sinh làm mù và chấm điểm bất cứ khi nào vẫn còn văn xuôi trụ lại cần biện minh.

1. Chọn 1 hoặc 2 tác vụ thực tế đại diện từ repository, mỗi tác vụ có rubric khách quan và các bài test áp lực hoặc đầu dò tự động.
2. Đăng ký trước quy tắc cắt tỉa trước khi chạy bất kỳ nhánh nào. Ví dụ, bỏ bộ văn bản lớn hơn trừ khi trung vị của nó vượt bộ nhỏ hơn ít nhất 2 điểm mà không có hồi quy nào trên bài test đầu dò.
3. Chạy 3 bản lặp sạch cô lập cho mỗi điều kiện trên các commit sạch chỉ khác nhau ở phần văn bản đang thử:
   - Điều kiện A có đầy đủ chỉ dẫn và skill hiện tại.
   - Điều kiện B chỉ có chỉ dẫn đặc thù miền nghiệp vụ.
   - Điều kiện C chỉ có chỉ dẫn gốc tối thiểu, với không skill và không tài liệu phụ.
4. Kiểm toán transcript thô của mọi lượt chạy để xem các file thực sự được mở và rò rỉ. Phân biệt file mà agent thực sự mở với file chỉ nằm sẵn trong system prompt, và gắn cờ bất kỳ lượt đọc chéo điều kiện nào vào lịch sử git, nhánh anh em, hoặc lượt chạy khác.
5. Chỉ chấm các diff và tạo tác build đã làm mù. Tước bỏ tên nhánh, commit SHA và ghi chú agent trước khi chấm. Chấm điểm bằng các bài test đầu dò tự động cộng với một model judge riêng thuộc vendor khác, cân bằng đối xứng thứ tự cho các so sánh theo cặp.

## 4. Báo cáo, cắt tỉa theo quy tắc, và mã hóa lỗi

1. Báo cáo bảng điểm qua các Điều kiện A, B và C gồm trung vị, độ trải rộng giữa các bản lặp, tỷ lệ pass bài test đầu dò, và kích thước byte trước và sau.
2. Liệt kê mọi tài liệu và skill chưa từng được mở, mọi rò rỉ hoặc lỗi làm mù phát hiện trong transcript hoặc tạo tác, và mọi trường hợp văn bản thêm vào giúp ích hay gây hại.
3. Xóa mọi tài liệu, quy tắc hoặc skill trượt quy tắc cắt tỉa đã đăng ký trước. Không bao giờ biện minh giữ lại văn xuôi không đạt ngưỡng.
4. Chuyển đổi mọi dạng lỗi lặp lại thấy qua các bản lặp thành test, kiểu, hoặc lint thay vì thêm văn xuôi mới.
