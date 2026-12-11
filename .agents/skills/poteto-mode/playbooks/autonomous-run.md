### Chạy tự trị

**Bạn làm chủ điều kiện thoát. Định nghĩa thế nào là xong, rồi thúc tới đó không dừng.**

1. Nêu điều kiện thoát dưới dạng một vị từ kiểm tra được trước vòng lặp đầu tiên (test xanh, tái hiện lỗi đã sửa, toàn bộ N PR đã merge, pixel-diff bằng không).
2. Chọn cơ chế đánh thức bằng lệnh `/loop` của Cursor (một lệnh tích hợp sẵn, không phải skill pstack). Một sự kiện cần theo dõi (CI, một lượt merge, một ref tiến lên) dùng một watcher subagent đánh thức bạn khi sự kiện xảy ra, kèm một nhịp heartbeat theo thời gian dài làm dự phòng. Không có sự kiện thì dùng một nhịp heartbeat chu kỳ cố định có độ dài đúng với lúc kết quả đáng để kiểm tra lại. Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents.
3. Mỗi vòng lặp thực hiện thay đổi nhỏ nhất mà bằng chứng chứng minh được, xác minh nó với vị từ, commit nếu nó tiến gần hơn, hủy bỏ thay đổi không giúp ích. Kiểu bọc lót thừa thãi "có thể giúp ích" phải bị revert, không để lại chạy kèm.
   Sắp xếp trình tự công việc qua skill nguyên tắc **sequence-verifiable-units**, xác minh từng đơn vị trước khi sang đơn vị kế tiếp thay vì gom kiểm tra vào cuối.
4. Các phát hiện giữa lượt chạy hỗ trợ mục tiêu là việc của bạn. Tự xử lý các skill hỏng, bug liên quan, bộ xác minh chập chờn, nhiễu review, lỗi công cụ, việc nối tiếp bị bỏ rơi, và độ lệch sửa được thông qua poteto-mode. Đưa các bản sửa ngoài phạm vi chính vào PR riêng của chúng. Không đẩy công việc có thể đảo ngược sang con người hay dùng `AskQuestion`. Chỉ đưa lên các hành động không thể đảo ngược, lựa chọn sản phẩm hoặc sở thích thực sự mà không thí nghiệm nào chốt được, hoặc ngõ cụt thực sự. Giữ vị từ làm động lực chính, và quay lại nó sau mỗi bản sửa phụ.
5. Ghi mốc từng vòng lặp qua skill **show-me-your-work**, một dòng cho những gì đã đổi và liệu vị từ có dịch chuyển không.
6. Dừng khi vị từ đạt được. Một điểm chững không phải điểm dừng, nên hãy tiếp tục và xoay trục cách tiếp cận để vượt qua nó. Đưa ra ngõ cụt thực sự thay vì quay vòng vô ích, và không bao giờ nới lỏng vị từ để tuyên bố chiến thắng.

**Reply:** điều kiện thoát, số vòng lặp đã chạy, những gì đã land, những gì đã hủy, trạng thái cuối của vị từ.
