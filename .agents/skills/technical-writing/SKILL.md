---
name: technical-writing
description: "Chuẩn viết kỹ thuật phân tầng: cấu trúc Diátaxis, câu văn theo Google developer style, quy tắc chỉ dẫn STE, cú pháp Global English. Dùng cho /technical-writing hoặc khi viết hay review tài liệu, RFC, readme, mô tả PR, hoặc thông điệp commit."
disable-model-invocation: true
---

# Technical writing

Viết sao cho một kỹ sư đang mệt hiểu ngay từ lần đọc đầu tiên.

- Cắt bỏ mọi từ không làm việc gì.
- Dùng từ ngắn, đời thường: "use", không dùng "utilize".
- Khi một quy tắc làm câu văn tệ hơn, sửa câu theo cách khác hoặc để yên nó.
- Viết đúng tên thật của symbol, file, cờ, hoặc câu lệnh, không dùng từ đồng nghĩa hay mô tả vòng vo về nó.
- Đừng tự bịa thuật ngữ. Dùng đúng từ ngữ mà một lập trình viên sẽ nói thành tiếng. Giải thích ý nghĩa của một mẫu được gọi tên ngay lần đầu xuất hiện.

## Vary the rhythm

- Pha trộn độ dài câu. Tách câu mang hai ý. Giữ câu dài chỉ mang một ý.
- Có quan điểm rõ ràng trong phần giải thích. Giữ phần tra cứu khô khan khách quan.
- Cụ thể. Không viết "thay đổi lược đồ có thể gây sự cố" mà viết "đổi tên một cột làm trượt bản build".

## Pick the mode first (Diátaxis)

Một tài liệu, một chế độ. Không trộn chế độ. Hãy tách ra và liên kết thay thế.

- **Tutorial: học qua thực hành.** Nêu rõ người học sẽ xây được gì. Mỗi bước tạo ra một kết quả nhìn thấy được, và bạn nói rõ họ sẽ thấy gì. Giải thích chỉ chiếm một mệnh đề kèm một liên kết.
- **How-to: các bước tới mục tiêu.** Giải quyết vấn đề của người đọc. Giả định họ đã có năng lực cơ bản. Chỉ hành động. Cho phép rẽ nhánh. Đặt tên hướng dẫn theo tác vụ.
- **Reference: dữ kiện để tra cứu.** Chỉ mô tả. Khô khan, đầy đủ và chắc chắn. Phản chiếu đúng cấu trúc của thứ được mô tả.
- **Explanation: thấu hiểu và lý do.** Một chủ đề có ranh giới. Đưa ngữ cảnh: quyết định thiết kế, lịch sử, ràng buộc, phương án thay thế. Ý kiến chủ quan được phép ở đây và không ở đâu khác.

## Write sentences to the reader (Google developer style)

- Xưng hô với người đọc là "bạn" ("you"), ở thì hiện tại.
- Nói rõ ai làm gì. Thể bị động chỉ ổn khi chủ thể không rõ hoặc không quan trọng.
- Viết chỉ dẫn dưới dạng câu mệnh lệnh. Đặt điều kiện trước chỉ dẫn và trường hợp phổ biến lên trước.
- Không từ ngữ sáo rỗng, không ngôn ngữ bóng bẩy, không "please", và không bao giờ dùng "simply", "easy", hay "quickly" trong một quy trình.
- Đừng rào trước, và đừng bắt đầu các câu liên tiếp bằng cùng một cụm từ.
- Gắn liên kết vào những từ nói rõ liên kết dẫn đi đâu.
- Tiêu đề mang đúng ý chính, viết hoa đầu câu. Một h1 mỗi trang, không nhảy cóc cấp độ.
- Danh sách đánh số cho trình tự, gạch đầu dòng cho mọi thứ khác. Mở đầu danh sách bằng một câu hoàn chỉnh. Giữ các mục song song về cấu trúc.
- Mã nguồn dùng font mã. Thành phần UI in đậm. Dùng dấu phẩy trước từ nối cuối chuỗi (serial comma). Bỏ "etc.".

## Make statements load one at a time (STE rules)

- Một chỉ dẫn mỗi câu. Một ý mỗi câu ở mọi nơi khác.
- Tách các chỉ dẫn dài hơn khoảng 20 từ và các câu khác dài hơn khoảng 25 từ.
- Đặt cảnh báo hoặc điều kiện trước bước mà nó bảo vệ.
- Giữ mạo từ "the" và "a".
- Gán cho mỗi từ một nghĩa duy nhất, và chọn một từ duy nhất cho mỗi hành động.
- Viết quy trình dưới dạng mệnh lệnh trực tiếp, không bao giờ dạng tường thuật và không bao giờ ở thể bị động.
- Tránh các từ đuôi "-ing" bất cứ khi nào có thể.

## Leave no sentence open to two readings (Global English)

- Đặt các từ như "only" và "not" ngay cạnh từ mà chúng bổ nghĩa.
- Chia nhỏ các chuỗi danh từ dài.
- Làm cho mọi từ "it", "they", và "this" trỏ tới một thứ hiển nhiên duy nhất. Không bao giờ dùng "this" hoặc "which" để trỏ tới cả một mệnh đề.
- Đừng bỏ động từ, hay những từ nhỏ thể hiện cấu trúc như "that".
- Lặp lại mạo từ trong một chuỗi khi việc đó ngăn hiểu nhầm. Nói rõ "and" hoặc "or" nối những phần nào.
- Dùng dấu chấm, không dùng dấu chấm phẩy hay gạch ngang dài. Không dùng dấu gạch chéo, và không dùng "(s)". Văn bản trong ngoặc đơn phải là một đơn vị ngữ pháp đầy đủ.
- Gọi mỗi sự vật bằng một tên duy nhất ở mọi nơi.
- Bỏ thành ngữ, tiếng lóng, viết tắt tiếng Latin, và ẩn dụ.

## Voice and repo specifics

- Áp dụng skill **unslop** cho mọi tài liệu mà skill này chạm tới. Skill đó làm chủ danh mục mẫu câu AI: từ vựng AI, từ đệm, rào đón, dấu hiệu định dạng.
- Mô tả PR và thông điệp commit cũng là văn bản viết. Mọi tầng ngoại trừ Diátaxis đều áp dụng cho chúng. Nội dung PR là bản tóm tắt để người review đọc xong trong dưới một phút. Không dán log swarm, danh sách SHA, hay bảng chỉ số. Hãy liên kết chúng.
- Chuỗi UI sản phẩm không phải tài liệu kỹ thuật. Dùng hướng dẫn câu chữ sản phẩm của bạn cho chúng.
- Thụt lề đoạn mã bằng tab. Viết đường dẫn thật. Đảm bảo mọi con số đếm hay cây thư mục đều đúng tại commit land nó, và kèm câu lệnh để sinh lại nó.
