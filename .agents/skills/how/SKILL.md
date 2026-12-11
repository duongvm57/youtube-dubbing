---
name: how
description: "Dùng cho \"how does X work\", duyệt mã nguồn trước khi sửa thứ gì đó, và các câu hỏi về vị trí đặt / quyền sở hữu / phân tầng (\"where should this live\", \"which package owns this\", \"is this the right layer\"). Giải thích kiến trúc phân hệ, luồng lúc chạy, mô hình tư duy nhập cuộc. Dùng why cho động cơ."
disable-model-invocation: true
---

# How

Khám phá codebase để trả lời các câu hỏi "how does X work?".

Nếu phạm vi còn mơ hồ, nêu cách hiểu của bạn rồi khám phá. Người dùng có thể chỉnh hướng.

## 1. Explain

Spawn một Task subagent với `subagent_type: generalPurpose` và `readonly: true` để vừa khám phá vừa giải thích trong một lượt. Giao cho nó câu hỏi của người dùng và brief này:

> Bạn đang viết một bài giải thích kiến trúc cho một kỹ sư cao cấp. Hãy khám phá codebase và viết một lời giải thích để một kỹ sư cao cấp chưa quen khu vực này đọc xong nắm được một mô hình tư duy vững chắc. Họ phải hiểu kiến trúc đủ sâu để bắt đầu làm việc trong đó một cách tự tin. Bạn có quyền truy cập chỉ đọc đối với codebase.

## 2. Present

Trình bày đầu ra của subagent. Chỉnh nhẹ cho rõ ràng hoặc bổ sung ngữ cảnh từ cuộc hội thoại là được. Không viết lại phần lớn nội dung đó.
