---
name: benchmark-checklist
description: "Kiểm duyệt một phép đo hiệu năng (yếu tố giới hạn, tinh chỉnh, giới hạn vật lý, lỗi, độ lặp lại, mức độ liên quan, và liệu công việc có thực sự diễn ra không) trước khi báo cáo hoặc hành động dựa trên nó. Dùng khi bạn chạy benchmark hoặc báo cáo mức tăng tốc hay suy giảm mà bạn đo được."
disable-model-invocation: true
---

# Benchmark checklist

Dùng danh sách này khi bạn tạo ra một con số hiệu năng: trước và sau của một PR, một tuyên bố suy giảm, một bộ đo hillclimb, hoặc lựa chọn thư viện hay cấu hình. Trả lời từng câu hỏi bằng bằng chứng từ lượt chạy, không bằng phỏng đoán về mã nguồn.

Với một ước lượng nhanh mà người dùng hỏi, một lượt chạy là đủ. Vẫn kiểm tra câu 4 và câu 7, và nói rõ đó chỉ là một lượt chạy. Bỏ qua phần còn lại trừ khi lượt chạy đó trông bất thường. Một lựa chọn giữa các phương án không bao giờ là ước lượng nhanh.

## Before you run anything

- Viết xuống khẳng định bạn dự kiến đưa ra, bằng đúng lời bạn sẽ ship ("export is 30% faster at p50 on the 60k-row dataset"). Các câu hỏi sẽ kiểm chứng câu đó.
- Đọc script đo đạc. Ghi chú nó bấm giờ gì, đếm gì, và bỏ qua gì.
- Kiểm tra tải trung bình bằng `uptime` và số nhân bằng `nproc`. Nếu máy đang bận, tìm xem thứ gì đang chạy. Nếu không thể dừng nó, chạy xen kẽ các bên để cả hai chịu cùng mức nhiễu, và nói rõ điều đó trong báo cáo.

## The questions

1. **Tại sao không nhanh gấp đôi?** Gọi tên yếu tố giới hạn. Profile trong một lượt chạy bạn không báo cáo, vì profiler và tracer làm chậm công việc. Dùng CPU theo tiến trình (`top`, `pidstat`), profiler lúc chạy (`node --cpu-prof`, `py-spy`, `perf`), I/O wait, và số syscall (`strace -c` trên Linux), rồi ánh xạ điểm nóng về mã nguồn. Theo dõi cả bộ sinh tải: nếu nó bão hòa trước, bạn đang đo bộ sinh tải. Nếu một thay đổi không làm dịch con số, yếu tố giới hạn giải thích vì sao, nên tìm nó trước khi gọi thay đổi là vô ích.
2. **Đã được tinh chỉnh chưa?** Chạy mọi bên đúng cách sản xuất chạy nó: bản build release, cờ và biến môi trường sản xuất, thiết lập gộp lô và giao dịch, connection pool, cache nóng hoặc lạnh đúng như sản xuất thấy, cùng phiên bản và dữ liệu. Nếu một bên chạy mặc định, bạn đang so sánh cấu hình, không phải bản cài đặt. Một yếu tố giới hạn là do cấu hình (commit mỗi dòng, build debug, thiếu chỉ mục) nghĩa là bên đó chưa được tinh chỉnh. Tinh chỉnh nó rồi đo lại trước khi chọn bên thắng. Nếu bạn không thể tinh chỉnh nó, không chọn bên thắng từ lượt chạy đó. Khi người dùng đang chọn thứ để áp dụng, thu hẹp khẳng định về đoạn mã đúng như cách nó ship hôm nay không giải quyết được vấn đề này, vì họ áp dụng lựa chọn đó, không phải cấu hình hôm nay.
3. **Nó có phá vỡ giới hạn vật lý không?** Làm phép tính số học. So sánh byte mỗi giây với băng thông đĩa và mạng, số thao tác mỗi giây nhân chi phí mỗi thao tác với số nhân CPU của bạn, và thời gian tiết kiệm được với thời gian phần bị thay đổi từng chiếm. Loại bỏ một phần chiếm 10% lượt chạy chỉ có thể làm lượt chạy nhanh hơn tối đa khoảng 11%. Một kết quả vượt giới hạn đang đo một thứ khác với công việc, như cache, no-op, hoặc một lỗi.
4. **Nó có báo lỗi không?** Đếm số lần thất bại và phản hồi không thành công, và kiểm tra đầu ra đúng đắn, không chỉ có mặt. Từ chối thường rất nhanh, còn timeout và thử lại thì chậm. Nếu script không đếm lỗi, hãy thêm bộ đếm.
5. **Nó có tái lập được không?** Chạy mỗi bên ít nhất 5 lần, luân phiên (A, B, A, B, cứ thế) để khởi động nóng, khởi tạo lười, cache và độ trôi không thiên vị bên nào. Báo cáo trung vị và khoảng dao động. Một khoảng cách nhỏ hơn độ biến thiên giữa các lần chạy không phải khác biệt đo được. Khi khoảng cách sát sao, dùng kiểm định rank-sum hoặc thống kê riêng của bộ đo.
6. **Nó có đáng kể không?** Bên cạnh mọi kết quả vi mô, đo đường chạy đầu cuối mà người dùng chờ đợi, với kích thước dữ liệu và mức đồng thời thực tế, và báo cáo kết quả vi mô như tỷ phần của toàn thể. Một hàm phụ chiếm 1% thời gian một yêu cầu chỉ có thể làm yêu cầu nhanh hơn tối đa 1%, dù hàm phụ đó nhanh cỡ nào.
7. **Nó có thực sự diễn ra không?** Xác nhận công việc chạy bên trong vùng bấm giờ: yêu cầu đến được server, các dòng đã được ghi, các byte đã được đọc, và mã đã dùng kết quả. Mã lười (generator không ai lặp qua, promise không ai await, kết quả mà JIT có thể bỏ đi) và timeout tạo ra con số cho công việc chưa từng diễn ra.

## Report

- Mở đầu bằng phán quyết: nhanh hơn, chậm hơn, không có khác biệt đo được, hoặc chưa kết luận được.
- Đưa con số kèm đơn vị, số lượt chạy, khoảng dao động, và yếu tố giới hạn. Ví dụ, "p50 41 ms → 33 ms, median of 7 runs per side, range 32 to 35 ms after, bound by JSON parsing on one core."
- Gọi phán quyết là chưa kết luận được khi bạn khẳng định có khác biệt nhưng không gọi tên được yếu tố giới hạn, khi một bên chạy chưa tinh chỉnh, hoặc khi bạn chưa kiểm tra được câu 4 và câu 7. Nêu rõ lỗ hổng.
- Giữ nội dung PR ở một con số chính duy nhất. Đặt số lượt chạy, khoảng dao động và bằng chứng yếu tố giới hạn vào một tạo tác hoặc file ghi chú được liên kết.

## Other perf material

- Kiểm duyệt mức nền của playbook **Perf issue** trước khi playbook lập kế hoạch từ nó, và từng con số sau đó.
- Kiểm duyệt bộ đo của playbook **Hillclimb** trước khi nó được đóng băng. Bộ đo đã đóng băng sau đó in ra số lỗi và số lượng công việc, nên mỗi bước giữ hay revert kiểm tra câu 4 và câu 7 miễn phí.
