---
name: no-comments
description: "Spawn Comment Sicko, sửa các phát hiện được chấp nhận, và đề xuất mã hóa cho các ràng buộc được nêu."
disable-model-invocation: true
---

# No comments

Spawn Comment Sicko. Hành động trên các phát hiện được chấp nhận.

Tôn trọng góc nhìn mới mẻ của Comment Sicko.

## Scope

Dùng các file hoặc diff do người gọi chỉ định. Nếu không, dùng diff hiện tại so với nhánh nền, mặc định là `main`, bao gồm cả working tree.

## Steps

1. Spawn `Task` với `subagent_type: "comment-sicko"`. Truyền phạm vi. Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents của skill **poteto-mode**. Không lặp lại các quy tắc của nó.
2. Kiểm tra báo cáo và diff của nó. Từ chối các chỉnh sửa mã ứng dụng, vượt phạm vi, xóa nhầm mục được ngoại lệ bảo vệ, lý do `MUST KILL` nêu sai, và các cờ coi mã có chủ đích cần giữ là có lỗi. Các cờ định hình lại về điều bất ngờ trong mã của chính mình vẫn phải hành động. Không khôi phục các comment đó. Một mục giữ lại chỉ trụ được khi có bằng chứng rằng nó nói về thứ ta không thể thay đổi. Kiểm toán các chỉ thị tắt cảnh báo lint và TypeScript trong phạm vi bị bỏ sót. Các chỉ thị tắt cảnh báo về tính đúng đắn hoặc an toàn vẫn là `MUST KILL` phải hành động. Chỉ khôi phục các đoạn xóa khi có ngoại lệ chính xác và bằng chứng trong phạm vi. Trước khi chấp nhận các lệnh xóa hoặc giữ mỏng kiểu `IMPORTANT` hay `do not remove`, lần theo symbol của chúng hoặc chạy `/why` trên nó. Nếu lệnh xóa mơ hồ, không khôi phục. Nếu lệnh giữ bị bác bỏ hoặc vẫn mơ hồ, xóa nó. Revert và chạy lại một báo cáo bị từ chối kèm nêu rõ lý do trượt. Từ chối lần thứ hai, báo cáo nó còn mở, và đánh trượt `/no-comments`.
3. Sửa trực tiếp các cờ tầm thường được chấp nhận bằng cách xóa nhánh chết, bỏ một tham số, hoặc dùng API thật. Nếu bất kỳ bản sửa nào cần hình dạng thiết kế, chạy `/architect` một lần cho tập được chấp nhận và mã xung quanh. Dừng ở bản phác thảo. Architect định hình. Bước 4 cài đặt.
4. Cài đặt bản sửa nguyên nhân gốc nhỏ nhất trong phạm vi. Loại bỏ mọi giải pháp chắp vá đã nêu tên. Nếu nguyên nhân gốc nằm ngoài phạm vi, land bản sửa nhỏ nhất trong phạm vi và báo phần còn lại đang mở. Các skill **principle-fix-root-causes** và **principle-redesign-from-first-principles** chỉ dẫn hướng ý định. Không skill nào cho phép nới rộng rào phạm vi hay sửa các trường hợp ngoài phạm vi. Không bao giờ gắn thêm guard chữa triệu chứng.
5. Các comment ràng buộc nói `do not remove`, `do not change wording`, hoặc `talk to X before changing`. Giữ lại các mục nói về thứ ta không thể thay đổi. Đề xuất kiểu, kiểm tra lúc chạy, test, hoặc lint CI rẻ nhất trong phạm vi. Chờ phê duyệt tương tác. Chế độ không giám sát và eval yêu cầu người gọi duyệt trước. Nếu được duyệt, mã hóa rồi xóa. Nếu không, xóa, báo ràng buộc đang mở, và phác thảo phần việc ngoài phạm vi.
6. Báo cáo số comment đã xóa, các comment đã khôi phục, số lần chạy lại, phác thảo architect, các bản sửa, các đề xuất mã hóa, những thứ đã mã hóa, các ràng buộc chưa được cưỡng chế, và các công việc còn mở khác.
