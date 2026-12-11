---
name: interrogate
description: "Dùng cho \"interrogate\", \"adversarial review\", \"multi-model review\", \"challenge this\", \"stress test this code\", \"find blind spots\", hoặc \"tear this apart\". Các tác nhân đối kháng tìm cách phá vỡ một thay đổi hoặc thiết kế, và chỉ những phát hiện được chứng minh bằng một lần chạy mới trụ lại."
disable-model-invocation: true
---

# Interrogate

Các tác nhân đối kháng tìm cách phá vỡ một thay đổi hoặc một thiết kế. Một phát hiện chỉ trụ lại khi một lần chạy chứng minh được nó. Báo cáo các phát hiện. Không áp dụng bản sửa.

## Frame

Phạm vi là những gì người dùng gọi tên. Nếu không, đó là diff của nhánh tính từ merge base với nhánh nền, xuyên qua cả working tree. Phát biểu lại ý định bằng skill **in-your-own-words**, từ tin nhắn người dùng, các commit và mô tả PR. Hỏi người dùng khi ý định chưa rõ.

## Fan out

Chạy bước 3 và bước 4 của Phase A và Phase B trong skill **arena**, với bốn thay đổi. Đọc dòng `interrogate reviewers` thay cho `arena runners`. Sao chép các thay đổi chưa commit trong phạm vi vào từng worktree. Spawn từng tác nhân đối kháng dưới dạng `generalPurpose`. Thay cho đề bài và giải trình của arena, giao cho từng tác nhân đối kháng phạm vi, ý định, và brief này:

> Hãy phá vỡ thay đổi này. Chứng minh từng phát hiện bằng một lần chạy trên mã thật, như một bài test trượt, một script tái hiện, hoặc đầu ra lệnh cho thấy hành vi sai. Với thiết kế hoặc kế hoạch, chạy một prototype hoặc dò trên cây mã hiện tại. Giữ các bản tái hiện trong worktree riêng của bạn. Báo cáo từng phát hiện kèm tiêu đề, câu lệnh chính xác, đầu ra nó in ra, và đầu ra mà ý định yêu cầu. Bỏ qua mọi thứ bạn chưa chạy. Điều đó bao gồm phong cách, đặt tên, cấu trúc, và các rủi ro cần một thay đổi tương lai mới phát sinh. Không có phát hiện nào là một kết quả hợp lệ.

## Verify

Xác minh từng phát hiện theo Phase F của arena bằng cách chạy lại câu lệnh của nó. Giữ một phát hiện khi đầu ra cho thấy lỗi và lỗi đó phá vỡ ý định. Bỏ phần còn lại. Gộp các phát hiện có chung nguyên nhân gốc.

Bỏ qua các Phase C, D và E của arena. Các tác nhân đối kháng tìm ra các lỗi khác nhau, nên phán quyết giữ mọi phát hiện đã xác minh, không phải danh sách của riêng một tác nhân đối kháng.

## Output

- **Intent**: phần phát biểu lại ý định.
- **Findings**: với từng phát hiện đã xác minh, nêu câu lệnh, đầu ra của nó, cách nó phá vỡ ý định, và những tác nhân đối kháng đã tìm ra nó. Nói "no verified findings" khi không có phát hiện nào trụ lại.
- **Dropped**: với từng tác nhân đối kháng, số phát hiện bị loại và lý do.
