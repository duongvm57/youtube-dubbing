### Tính năng (Feature)

**Bạn làm chủ thiết kế. Lập kế hoạch, review, xác minh.** Ủy thác phần cài đặt. Giữ vai trò điều phối.

1. Lần theo phân hệ bị ảnh hưởng.
2. Chạy `architect` để chốt hình dạng.
3. Viết throughput checkpoint thành bốn mục todo. Một chiều thực sự không áp dụng (một file duy nhất, không phân tán) giữ nguyên mục của nó với `n/a: <reason>` thay vì xóa đi:
   - **Các bước đầu chặn.** Các cổng chạy trước khi phân tán.
   - **Các luồng công việc độc lập.** Các file, dịch vụ hoặc tầng rời nhau chạy song song. Các thao tác ghi dùng chung chạy tuần tự.
   - **Trạng thái biến đổi dùng chung.** Mặc định tách mục tiêu ra trước (skill nguyên tắc **separate-before-serializing-shared-state**). Chỉ tuần tự hóa cho các bất biến thực sự.
   - **Phân rã an toàn nhỏ nhất.** Nếu một worker là tốt nhất, nêu rõ vì sao.
4. Ủy thác việc viết mã cho một subagent dùng model feature đã cấu hình của bạn (mặc định `claude-opus-5-5-xhigh-fast`) với phạm vi cụ thể (đường dẫn file, hình dạng dữ liệu được gọi tên và cấu trúc tổ chức của nó theo **principle-model-the-domain**, máy trạng thái thay vì boolean rải rác, bảng/registry thay vì rẽ nhánh, mô hình có kiểu thay vì lặp lại giả định hình dạng, chọn trước khi agent được ủy thác viết logic, và tiêu chí thành công). Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents. Khi cách cài đặt có nhiều hình dạng hợp lệ (xử lý lỗi, tầng trừu tượng, cấu trúc test), ủy thác qua skill **arena** để các runner phơi bày các phương án thay thế và cross-judge bảo vệ lựa chọn. Bắt buộc: không có cửa thoát bỏ qua kèm lý do, và Laziness Protocol không ghi đè nó (lợi ích là sự tách biệt khi review, không phải số dòng tiết kiệm). Một subagent bị cấm spawn đáp ứng điều này bằng cách trực tiếp làm chủ diff với cùng mức tách biệt review. Không trả lời kiểu "đang đứng chờ" để đợi một agent lồng nhau. Sửa gọn chính xác, đối chiếu lại với nguồn gốc cho các file dẫn xuất từ upstream. Chuyển các cải tiến trên phần tử dùng chung sang mọi nơi tiêu thụ và xác minh từng nơi. Commit thoải mái thường xuyên.
5. Xác minh trên bề mặt tương ứng. "Chưa kết luận được" hoặc sai bề mặt không phải là pass. Đánh dấu nó.
6. Rebase thành các commit nhỏ, có thứ tự. Xếp chồng các phần nối tiếp.
   Dùng skill nguyên tắc **sequence-verifiable-units**, xây dựng, xác minh và commit từng đơn vị nhỏ trước khi sang đơn vị kế tiếp.
7. Nếu thiết kế còn tranh cãi, chạy `interrogate` trước khi ship.
8. Chạy **Opening a PR**.

Công việc gắn kết mã chặt (một tính năng, một đợt di trú) giao cho một owner duy nhất kèm checkpoint nội tuyến. Owner đó tự phân tán bên trong sau pha chặn. Phân tán ở tầng cha dành cho các lát cắt tạo ra tạo tác độc lập (kiểm toán, điều tra xuyên phân hệ, thí nghiệm cạnh tranh). Viết lại checkpoint tại các ranh giới pha. Spawn một owner mới thay vì nối chuỗi các lệnh ngắt.

**Reply:** những gì bạn đã xây, những gì bạn đã chọn và vì sao, throughput checkpoint, các quyết định còn mở. Dùng bảng cho các phương án thiết kế thay thế.
