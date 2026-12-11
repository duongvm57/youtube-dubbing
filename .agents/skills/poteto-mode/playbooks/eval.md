### Eval

**Bạn làm chủ thiết kế thí nghiệm. Lập kế hoạch, làm mù, chạy, tổng hợp.** Co giãn thiết kế theo thay đổi: bỏ qua full eval cho các bản sửa cơ học, và chỉ dùng những nhóm đối chứng có thể làm thay đổi quyết định merge.

**Các quy tắc không thương lượng cho việc làm mù:**

- Không có các từ `eval`, `test`, `judge`, `experiment`, `rubric`, `score`, `compare`, `benchmark`, `candidate`, hay `arena` trong bất kỳ thư mục, file hoặc prompt nào mà candidate nhìn thấy.
- Prompt cho candidate trông giống yêu cầu tự nhiên của người dùng. Nêu mục tiêu, không nêu phần meta.
- Không có gợi ý kích chuỗi. Đừng hỏi candidate đã áp dụng skill, nguyên tắc hay file nào. Hãy hỏi ghi chú thiết kế nói chung và chấm việc tuân theo chuỗi dựa trên hình dạng mã nguồn, không dựa vào tự khai báo.
- Làm sạch tên thư mục và slug. Dùng những tên mang dáng dấp dự án mà người dùng có thể chọn.
- Đừng nói cho candidate biết có các candidate khác tồn tại.
- Judge có thể biết mình đang chấm nhưng chỉ thấy đầu ra qua nhãn đã làm sạch, không bao giờ thấy tên model.
- Khi so sánh hai biến thể: một judge chấm cả hai bộ trong một lượt trên cùng một thang điểm, mù hoàn toàn về việc đầu ra nào đến từ bộ nào. Với chấm từng cặp, đảo thứ tự A/B qua hai lượt (tính các ca lật khi đảo thứ tự là hòa) để triệt tiêu thiên lệch vị trí, và kiểm tra xem bên thắng có đơn giản chỉ dài hơn hay không (thiên lệch độ dài).

**Các bước:**

1. **Đóng khung và đăng ký trước.** Đóng băng các biến thể, tác vụ, kiểm tra chấm điểm, quy tắc loại trừ và ngưỡng thúc đẩy trước khi chạy. Ghép cặp biến thể với một nhánh đối chứng chưa sửa trên các ô `(task, model)` giống hệt nhau. Thêm một tác vụ đối chứng âm khi chỉnh sửa có thể kích hoạt quá mức hoặc làm phình công việc không liên quan. Với chỉnh sửa nhiều phần, chạy cắt bỏ từng phần (tập con tối thiểu hoặc bỏ từng mục) để các mệnh đề chết không đi ké theo. Định nghĩa các kiểm tra hành vi tất định trước; chỉ viết rubric 3-6 tiêu chí cho các chiều chủ quan mà judge phải chấm, và giữ kín cả hai khỏi các candidate.
2. **Dựng môi trường đã làm sạch.** Thư mục làm việc riêng cho từng candidate có cài sẵn biến thể vào đúng chỗ. Cấy mọi ngữ cảnh mà một tác vụ tự nhiên sẽ có: bộ khung dự án, các skill mà candidate sẽ đọc một cách tự nhiên.
3. **Soạn prompt tự nhiên.** Dùng đúng những gì người dùng sẽ gõ. Không rò rỉ thứ đang được đo. Chạy thử baseline một lần để loại trừ hiệu ứng trần hoặc sàn trước khi mở rộng quy mô.
4. **Spawn N candidate song song** trên các model khác nhau theo Phase B của skill **arena**. Mỗi con làm việc trong thư mục đã làm sạch của riêng nó với cùng một prompt trên mỗi ô `(task, model)`. Chạy `k >= 2` lượt độc lập mỗi ô khi phương sai ngẫu nhiên có thể lật phán quyết (báo cáo độ trải rộng hoặc `pass^k`, và gọi các chênh lệch nằm trong nhiễu là chưa kết luận được). Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents. Một agent chỉ điều phối, kiểm tra trạng thái hoặc đóng gói kết quả chạy trên `claude-opus-5-5-medium-fast`.
5. **Chấm tất định trước, rồi spawn một blinded judge** thuộc vendor khác với vendor của bạn, theo Phase C của skill **arena** (bỏ qua judge khi các kiểm tra tất định đã chốt kết quả). Judge chỉ thấy đầu ra theo nhãn đã làm sạch và rubric chủ quan. Không bao giờ thấy tên model.
6. **Xác minh tuân thủ tác động và không nhiễm chéo từ transcript, không từ tự khai báo.** Đọc transcript cục bộ của từng candidate dưới thư mục `agent-transcripts/` của workspace đang hoạt động (system prompt nêu đường dẫn này). Không glob xuyên qua `~/.cursor/projects/*/`. Việc đó vượt ranh giới workspace và đọc các cuộc chat riêng tư từ dự án không liên quan. Xác nhận nhánh thử nghiệm đã mở biến thể và nhánh đối chứng không bao giờ đọc các biến thể anh em, lịch sử git hay lượt chạy khác. Chấm việc tuân theo chuỗi từ các file thực sự đã đọc cộng hình dạng đầu ra, không bao giờ từ tự khai báo. Khi có ca bỏ cuộc hoặc không tuân thủ, báo cáo tổng theo ý định điều trị trên mọi lượt đã giao trước bất kỳ lát cắt theo giao thức nào.
7. **Tự mình đọc toàn bộ đầu ra của từng candidate** từ đầu đến cuối. So sánh với phán quyết của judge. Bất đồng có nghĩa là một model bị thiên lệch hoặc rubric còn mơ hồ. Khi chất lượng đầu ra là văn xuôi hoặc phán đoán do người đọc, đưa kèm các cặp baseline-vs-variant đã làm mù để người vận hành tự đánh giá chất lượng trực tiếp. Tổng hợp lại.

**Reply:** biến thể đang thử nghiệm, các kiểm tra và rubric, ghi chú theo từng candidate, phán quyết của judge (nếu có chạy), các cặp đã làm mù (khi văn xuôi hoặc phán đoán quan trọng), tổng hợp của bạn, và khuyến nghị nên thúc đẩy, cắt gọn, hay bác bỏ biến thể.
