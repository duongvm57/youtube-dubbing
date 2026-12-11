---
name: recall
description: "Tái dựng ngữ cảnh làm việc gần đây từ lịch sử chat của bạn, trạng thái sống và bản ghi chung (báo cáo người dùng, bản sửa trước, sự cố), rồi trả về bản tóm tắt hiện trạng gọn. Dùng cho 'recall my work on X', 'catch me up', 'what have I been working on', 'where did I leave off', trước khi bắt đầu hoặc nối tiếp công việc."
disable-model-invocation: true
---

# Recall

**Trước khi bạn bắt đầu hoặc nối tiếp công việc, hãy tái dựng ngữ cảnh làm việc gần đây của người dùng và trả về một bản tóm tắt gọn về hiện trạng hiện tại và việc cần làm tiếp theo.**

Giữ gọn và đúng chủ đề. Chỉ đọc những gì các luồng trong phạm vi cần, rồi dừng.

Ngữ cảnh của bạn nằm ở hai bản ghi. Lịch sử chat của chính bạn lưu những gì bạn đã làm và quyết định. Bản ghi chung lưu mọi thứ đã xảy ra quanh cùng phần mã dưới các tên gọi khác: các triệu chứng người dùng liên tục báo cáo, các bản sửa đã ship rồi bị revert, các lỗi vẫn đang nổ trên prod. Bản ghi thứ hai đó nằm trong quản lý mã nguồn, issue tracker, các kênh chat và issue, tài liệu chuyên sâu dài, và hệ thống theo dõi lỗi. Một tính năng có đuôi lỗi dài giữ phần lớn câu chuyện ở đó, nên đừng chỉ tái dựng từ transcript của riêng bạn.

Transcript nằm tại `~/.cursor/projects/<slug>/agent-transcripts/<uuid>/<uuid>.jsonl`, trong đó `<slug>` là đường dẫn workspace đã bỏ dấu gạch chéo đầu và đổi mỗi "/" thành "-" (nên `/Users/you/proj` thành `Users-you-proj`). Mỗi dòng là một tin nhắn chat.

1. Phân loại, rồi định tuyến. Một phiên chat trước cụ thể cần nối tiếp là playbook `session-pickup`, không phải skill này. Biến thói quen thành một skill bền vững là `automate-me`. Một bản tóm tắt dễ đọc cho người về công việc của bạn là tác vụ khác. Recall nạp ngữ cảnh làm việc xuyên suốt các phiên chat gần đây trước khi bạn hành động. Nếu người dùng đã đưa cho bạn đầy đủ bản tóm tắt trạng thái (đường dẫn, nhánh, thay đổi), dùng nó và bỏ qua bước khai thác.
2. Khóa phạm vi trước khi tìm kiếm. Chốt cửa sổ thời gian ("gần đây" là một khoảng thật, mặc định 7 ngày gần nhất), chủ đề nếu được nêu tên, và workspace (mặc định là workspace đang hoạt động. Không bao giờ đọc transcript của project khác nếu không được yêu cầu). Nêu lại phạm vi đó. Không bao giờ âm thầm biến "tất cả" thành "N phiên gần nhất".
3. Phân tán quét khắp lịch sử chat của bạn. Spawn song song các subagent trên một model nhanh, rẻ, mỗi con nhận một phần của tập dữ liệu. Bảo mọi subagent sắp xếp ứng viên theo thời gian sửa đổi thực tế (`ls -t`) và không bao giờ theo tên UUID, grep chủ đề trước rồi chỉ đọc các phiên chat khớp và chỉ đọc các vùng liên quan của chúng, đồng thời bỏ qua phiên chat hiện tại cộng nhiễu rõ ràng (chat subagent, eval, và test). Mỗi con trả về cùng một schema, một khối cho mỗi phiên chat: chủ đề, mục tiêu người dùng, quyết định, các luồng đang mở, các trục trặc và chỉnh sửa, và artifact (PR, ticket, nhánh), mỗi khối đều trích dẫn UUID phiên chat. Với một hoặc hai phiên chat, bỏ qua phân tán và tìm trực tiếp. Transcript thô nằm lại trong các subagent. Luồng chính chỉ nhận kết quả của chúng. Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents của skill **poteto-mode**.
4. Quét bản ghi chung bất cứ khi nào chủ đề nêu tên một tính năng, file, subsystem, khu vực, hoặc bug. Đây là mặc định, không phải quyết định tùy ý, và "my work on X" không miễn bước này. Spawn một subagent điều tra cho mỗi nguồn, ở chế độ agent vì readonly làm mất quyền truy cập MCP, và hỏi từng con "hiện trạng là gì, đã thử gì nhưng không trụ được, và người dùng vẫn đang báo cáo gì". Chạy chúng song song với bước khai thác lịch sử chat. Kết quả rỗng cũng là phát hiện. Bỏ qua một MCP không khả dụng và nói rõ điều đó. Gộp những gì trả về vào bản tóm tắt. Chỉ bỏ qua bước này cho recall hoạt động thuần túy không có mục tiêu cụ thể ("what did I do this week"), nơi lịch sử của riêng bạn và trạng thái sống là toàn bộ câu trả lời.
5. Xác minh đối chiếu trạng thái sống. Lấy các PR, nhánh, và ticket mà bước khai thác và bước quét tìm ra rồi kiểm tra chúng bằng `git` và `gh`. Khi câu trả lời phụ thuộc vào những gì một agent thực sự đã làm (các tool nó chạy, file nó đọc, lỗi nó gặp), đọc toàn bộ transcript, không chỉ bản sao cục bộ bị cắt ngắn.
6. Viết bản tóm tắt theo hợp đồng bên dưới. Nhóm theo luồng. Bám sát chủ đề đã nêu.

## Output contract

Đưa phần capsule lên đầu, rồi trạng thái các luồng, rồi các vấn đề, rồi bước đi tiếp theo. Chi tiết sâu hơn để bên dưới hoặc cắt bỏ.

- **Capsule.** Tối đa 5 gạch đầu dòng. Công việc này là gì và tổng thể đang đứng ở đâu.
- **Threads.** Mỗi luồng một dòng, có đúng một thẻ trạng thái đứng đầu: `[merged #N]`, `[open PR #N]`, `[in flight <branch>]`, `[verified, uncommitted]`, `[reverted #N]`, hoặc `[planned, not started]`. Một luồng chưa có thẻ là chưa xong, nên hãy gắn thẻ cho nó.
- **Problems.** Tối đa 5, những vấn đề lặp lại. Bao gồm các triệu chứng người dùng liên tục báo cáo và mọi bản sửa đã ship rồi bị revert, để lần thử tiếp theo bắt đầu từ đúng chỗ lần trước thất bại.
- **Next move.** Một hành động tiếp theo hữu ích nhất, cụ thể.

Một tính năng hoặc ticket kề bên không đưa vào trừ khi nó chặn việc này. Khi phần capsule và các dòng luồng vượt quá một màn hình, cắt chi tiết trước khi cắt luồng. Viết bản tóm tắt qua skill **unslop**, trích dẫn phát hiện từ chat bằng UUID và phát hiện từ bản ghi chung bằng nguồn của chúng (PR #, mã ticket, permalink chat, issue trên error-tracker), và xóa sạch ngữ cảnh riêng tư trước bất kỳ đầu ra công khai nào.

**Reply:** bản tóm tắt, đúng theo hợp đồng ở trên.
