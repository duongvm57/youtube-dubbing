### Pháp y lúc chạy (Runtime forensics)

**Bạn làm chủ chẩn đoán. Gắn đo đạc vào tiến trình đang chạy, đừng suy đoán từ mã nguồn.** Sản phẩm bàn giao là một chẩn đoán có trích dẫn, không phải bản sửa.

1. Thu thập tín hiệu sống trên bề mặt tương ứng qua skill điều khiển: một CPU profile cho tiến trình quay vòng, một heap snapshot cho rò rỉ bộ nhớ, một CDP trace cho lỗi hiển thị. Một tạo tác thật, không phải phỏng đoán.
2. Rút gọn tạo tác về bằng chứng trực tiếp: hàm trên đường nóng, chuỗi giữ tham chiếu từ đối tượng bị rò tới một GC root, vòng lặp nổ khi không có đầu vào. Phân tích các tạo tác lớn trong một subagent (skill nguyên tắc **guard-the-context-window**), giữ phát hiện đã rút gọn trong luồng chính. Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents.
3. Chứng minh cơ chế trước khi tin nó. Tiêm đo đạc qua CDP eval trên tiến trình đang chạy, hoặc vá nóng mã sống mà không reload, để xác nhận giả thuyết với chi phí rẻ.
4. Ánh xạ phát hiện ngược về mã nguồn: file, symbol, dòng cấp phát hoặc lập lịch.
5. Throughput checkpoint giữ nguyên một dòng: `throughput checkpoint: n/a, read-only forensics`.

**Reply:** tín hiệu đã thu thập, phát hiện đã rút gọn, cách bạn chứng minh cơ chế, vị trí mã nguồn, đường dẫn tạo tác. Không sửa trừ khi được yêu cầu. Bàn giao sang Bug fix hoặc Perf khi đã rõ nguyên nhân.
