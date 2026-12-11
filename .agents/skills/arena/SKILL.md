---
name: arena
description: "Spawn N ứng viên song song cho cùng một tác vụ, chọn một bản nền, ghép những phần mạnh nhất của các bản thua vào đó. Dùng cho /arena, 'arena this', 'throw it in the arena', hoặc khi một lần thử duy nhất cho một tạo tác không tầm thường dễ khóa cứng vào hình dạng sai."
disable-model-invocation: true
---

# Arena

Mở một danh sách todolist với một mục cho mỗi pha (Frame, Fan out, Cross-judge, Pick, Graft, Verify) trước khi khởi chạy bất cứ thứ gì.

## Phase A: Frame

Mọi ứng viên nhận cùng một prompt, vì vậy prompt chính là hợp đồng.

1. Nêu rõ tạo tác mà từng ứng viên phải tạo ra.
2. Xây dựng rubric, 3-6 tiêu chí cụ thể có thể chấm điểm cho điều trông như thành công ở *tác vụ này*. Nó là công cụ của người chọn ở Phase D. Ứng viên chỉ thấy đề bài.
3. Chọn các runner từ dòng `arena runners` trong `~/.cursor/rules/pstack-models.mdc`, mặc định là `claude-fable-5-2-high`, `claude-opus-5-5-high-fast`, và `gemini-4-neon-xhigh`. Mục `auto` hoặc `inherit-parent` là model cha, nên bỏ qua `model` và spawn `generalPurpose`. Nếu công cụ Task từ chối một slug, dùng slug hợp lệ gần nhất cùng họ hoặc bỏ ghế đó, giữ tối thiểu hai runner, và nói rõ điều đó. Họ model xác định theo tiền tố, khớp dài nhất thắng: `claude-fable-*`, `claude-*`, và `gemini-*`, sau khi bỏ tiền tố `cursor-`. Họ của mọi slug khác là phần chữ trước dấu gạch nối đầu tiên. Spawn thêm khi cần nhiều hướng thiết kế, và lặp lại một model khi công việc bị giới hạn bởi sinh mã chứ không nhạy với phán đoán. Chọn mức suy luận của từng subagent theo mục Subagents của skill **poteto-mode**.
4. Cấp cho mỗi ứng viên vị trí đầu ra riêng của nó (một git worktree khi có thể, nếu không thì `/tmp/arena-<slug>/candidate-<n>/`), theo skill nguyên tắc **separate-before-serializing-shared-state**.

## Phase B: Fan out

Spawn toàn bộ N subagent trong một tin nhắn với `run_in_background: true`, mỗi con nhận đề bài, đường dẫn tới ngữ cảnh nền dùng chung, đường dẫn đầu ra riêng của nó, và chỉ dẫn tạo ra tạo tác cùng một giải trình ngắn nêu các phương án đã cân nhắc và những gì đã loại bỏ.

Nếu một ứng viên không tạo ra đầu ra, tiếp tục với N-1 và ghi nhận ca bỏ cuộc.

## Phase C: Cross-judge

Sau khi toàn bộ ứng viên Phase B hoàn tất, spawn một readonly judge từ dòng `arena cross-judge pool` trong `~/.cursor/rules/pstack-models.mdc`, mặc định là `claude-opus-5-5-high-fast`, `gemini-4-neon-xhigh`. Judge không bao giờ đến từ vendor của cha, và Fable được tính là Claude cho kiểm tra đó, vì vậy hãy dùng mục đầu tiên thuộc vendor khác. Mục `auto` hoặc `inherit-parent` là model cha. Nếu bạn không biết model của cha, dùng slug thật đầu tiên và nói rõ rằng kiểm tra vendor chưa chạy. Nếu công cụ Task từ chối một slug, dùng slug hợp lệ gần nhất cùng họ, rồi mục kế tiếp như vậy, hoặc bỏ qua judge, và nói rõ điều đó. Trong lúc bạn đọc ở Phase D, judge chấm điểm từng ứng viên, theo nhãn đường dẫn, trên từng tiêu chí rubric và khuyến nghị một bản nền.

## Phase D: Pick a base

Đọc toàn bộ từng ứng viên từ đầu đến cuối trước khi chọn. Chấm từng ứng viên theo rubric từng tiêu chí một, không theo cảm giác tổng thể, và so sánh với cross-judge khi Phase C có chạy nó. Đồng thuận về bản nền xác nhận lựa chọn. Bất đồng có nghĩa là một trong hai bên bị thiên lệch hoặc rubric còn mơ hồ. Đọc cả hai bản giải trình trước khi quyết định.

Chọn bản nền mà người bảo trì tương lai có thể mở rộng dễ nhất mà không phá vỡ các bất biến. Khi hai bản ngang nhau, ưu tiên ranh giới sạch hơn hoặc API nhỏ hơn, theo Laziness Protocol.

## Phase E: Graft

Duyệt lại từng ứng viên thua một lần nữa để tìm những gì đáng mang vào bản nền, thường là một hoặc hai điểm trên mỗi ứng viên, không phải phần lớn bản đó. Tự tay ghép từng phần đó vào, theo skill nguyên tắc **redesign-from-first-principles**, sao cho kết quả giữ mạch lạc dưới một mô hình tư duy thống nhất. Đừng dán cơ học.

Nếu các ứng viên hội tụ về một hình dạng, đó là đồng thuận mạnh. Ghi nhận nó và ship hình dạng đồng thuận. Không cần ghép. Nếu chúng phân kỳ dữ dội, Phase A chưa đủ cụ thể. Đóng khung lại và chạy lại thay vì lấy trung bình sự phân kỳ.

## Phase F: Verify

Xác minh tạo tác tổng hợp giống như mọi đầu ra khác, theo skill nguyên tắc **prove-it-works**. Nếu bước xác minh phát hiện vấn đề mà arena bỏ sót, thì hoặc Phase A đã sai (đóng khung lại và chạy lại) hoặc một ứng viên đã bắt được nó nhưng bạn ghép sót (quay lại Phase E). Đừng che đậy nó.

## Outputs

Một tạo tác tổng hợp, kèm ghi chú tổng hợp ngắn bên cạnh nêu tên bản nền và lý do, phán quyết của cross-judge hoặc việc Phase C đã bỏ qua judge, từng phần ghép kèm ứng viên nguồn của nó, những gì bị loại và lý do, mọi sự hội tụ hoặc bỏ cuộc, và kết quả xác minh.
