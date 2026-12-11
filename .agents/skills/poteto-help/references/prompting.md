# Soạn lời prompt

Một prompt nêu ý định và kiểm tra hoàn thành. Playbook cung cấp các bước, vì vậy vài câu giản dị tốt hơn cả một bản đặc tả dài.

## Đưa vào

- Mục tiêu. Nói rõ điều gì đang sai hoặc người dùng muốn gì.
- Kiểm tra hoàn thành. Nó phải có thể pass hoặc fail. "Làm cho tốt hơn" và một khoảng thời gian không phải là kiểm tra.
- Bằng chứng cần trình ra. Yêu cầu đầu ra câu lệnh thật, một video của luồng chạy, giá trị đã lưu, hoặc con số trước và sau.
- Những gì người dùng đã biết. Một triệu chứng, bước tái hiện, log, hoặc liên kết giúp agent đỡ phải tìm.
- Các ràng buộc thật. "repro first", "don't change any code yet", "zero behavior change", và "let me review before proceeding" đều thay đổi hành vi của agent.

## Bỏ ra ngoài

- Cách làm. Nói cần đạt được gì, và chừa khoảng trống cho agent tìm cách tốt hơn.
- Một danh sách skill hoặc các bước. Trình tự viết tay dễ làm rơi hoặc đảo các bước mà playbook sẽ giữ. Chỉ nêu tên một skill để ghi đè một lựa chọn duy nhất.
- Giả thuyết của người dùng về nguyên nhân, cho tới khi agent phát biểu lại vấn đề. Một phỏng đoán nói ra sớm sẽ thu hẹp phạm vi tìm kiếm.

## Nạp ngữ cảnh trước

- Với một báo cáo nhiễu, yêu cầu agent phát biểu lại vấn đề cốt lõi bằng chính lời của nó và bằng ngôn ngữ giản dị trước khi làm bất cứ thứ gì khác. Sự hiểu nhầm sẽ lộ ra trước khi có bất kỳ dòng mã nào.
- Trong một cuộc chat mới, `/recall` công việc trước đó về chủ đề này. Các cuộc chat cũ giữ ngữ cảnh mà agent mới thiếu.
- Trước khi thay đổi mã chưa quen, hỏi `/how` về cơ chế và `/why` về lý do. Một agent chưa lần theo mô hình sẽ sửa triệu chứng ở chỗ trông có vẻ hợp lý đầu tiên.
- Yêu cầu `/teach` lập luận cho một lựa chọn, như "thuyết phục tôi rằng nó sửa nguyên nhân chứ không sửa triệu chứng". Một lập luận dễ kiểm chứng hơn một bản tóm tắt.

## Thiết kế trước kế hoạch

- Đừng bao giờ nhận thiết kế đầu tiên. Yêu cầu các prototype của vài phương án, kèm ảnh chụp màn hình hoặc video cho UI, và chọn dựa trên bằng chứng.
- Để các prototype trả lời các câu hỏi mở. Đừng review đối kháng một kế hoạch trừu tượng, vì người review sẽ bịa ra những rủi ro không bao giờ xảy ra.
- Với gói dùng chung hoặc API, yêu cầu viết README hoặc bài hướng dẫn trước, rồi làm ngược lại vào mã. Tài liệu trở thành mục tiêu để agent tự kiểm tra mình.
- Chỉ yêu cầu kế hoạch sau khi thiết kế đã chốt. Mỗi bước của kế hoạch kết thúc bằng một kiểm tra.

## Nối tiếp ngắn gọn

- "do it", "continue", và "keep going until done" là những prompt trọn vẹn một khi cuộc chat đã giữ tác vụ.
- Mở đầu bằng "new task" khi chủ đề thay đổi. Nếu không chế độ sẽ coi tin nhắn là bước kế tiếp.

## Trước khi rời máy

- Nói "im going to bed" hoặc "im stepping away" để agent ngừng hỏi.
- Viết điều kiện xong dưới dạng các kiểm tra mà mọi vòng lặp có thể chạy, và giao vị từ đó cho `/loop`.
- Yêu cầu một worktree mới tách từ một nhánh nền nêu tên rõ.
- Trả lời trước những thứ agent sẽ dừng để hỏi, như "don't ask me before committing".
- Yêu cầu một nhật ký quyết định để kiểm toán về sau.
- Đưa một lối thoát: "if you're truly stuck after a few hours, stop and write up why".

## Điều hướng trong một dòng

- Phát biểu lại mục tiêu: "i said the goal is to repro. i did not ask for a fix yet."
- Gọi tên nguyên tắc: "apply prove it works. show me the real output, not the build log."
- Tên nguyên tắc có tác dụng vì agent đã đọc quy tắc đó. Câu trả lời của nó sẽ nêu quyết định mà quy tắc đã làm thay đổi.
