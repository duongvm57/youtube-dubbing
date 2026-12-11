### Pháp y dấu vết (Trace forensics)

**Bạn làm chủ chẩn đoán từ tạo tác.**

Phân biệt với **Runtime forensics**, vốn gắn đo đạc vào tiến trình đang chạy. Ở đây bản ghi đã tồn tại sẵn. Tạo tác là một tập dữ liệu cố định, hãy đọc nó, đừng chạy lại. Giữ công cụ ở mức tổng quát: bộ phân tích DevTools hoặc trace cho cpuprofile và `.json.gz`, trình soạn văn bản cho spindump, công cụ heap cho heapsnapshot.

1. Xác định định dạng và nạp bằng công cụ phù hợp. Phân tích các tạo tác lớn trong một subagent (skill **principle-guard-the-context-window**) và giữ phát hiện đã rút gọn trong luồng chính. Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents.
2. Chuyển đổi tạo tác thô sang dạng truy vấn được. Đổ trace hoặc heap snapshot vào sqlite, mỗi mẫu, frame hoặc node một dòng. Đạt được dạng truy vấn được trước khi đọc.
3. Thu hẹp về nguyên nhân. Truy vấn các frame chiếm nhiều thời gian nhất và đi theo cây lời gọi tới đường nóng. Với rò rỉ bộ nhớ, lần theo chuỗi giữ tham chiếu từ đối tượng bị rò tới một GC root. Với spindump, tìm luồng bị kẹt on-CPU hoặc bị chặn cùng lý do chờ của nó.
4. Quy chiếu về mã nguồn. Ánh xạ frame nóng về file, symbol và dòng thông qua chính các symbol của tạo tác. Một frame không có ánh xạ mã nguồn chưa phải là chẩn đoán. Phân giải các symbol, hoặc nói thẳng rằng tạo tác không mang chúng.
5. Nếu bạn có cặp bản ghi trước và sau, diff hai tạo tác để xác nhận. Ngược lại, đánh dấu phát hiện là giả thuyết mạnh nhất mà tạo tác hỗ trợ, không phải nguyên nhân đã xác nhận.
6. Trả lại một chẩn đoán có trích dẫn, không sửa trừ khi được yêu cầu. Định tuyến sang Bug fix hoặc Perf issue khi đã rõ nguyên nhân. Throughput checkpoint giữ nguyên một dòng: `throughput checkpoint: n/a, read-only forensics`.

**Reply:** tạo tác và định dạng, phát hiện đã rút gọn, vị trí mã nguồn, đường dẫn tạo tác, và liệu một cặp bản ghi có xác nhận nó không.
