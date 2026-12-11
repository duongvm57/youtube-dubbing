---
name: principle-prove-it-works
description: "Áp dụng sau khi hoàn thành tác vụ, trước khi tuyên bố xong. Xác minh trên tạo tác thật (chạy tính năng, đọc giá trị thực tế, kiểm tra diff), không dựa vào dấu hiệu thay thế, báo cáo tự chấm, hay 'it compiles.'"
disable-model-invocation: true
---

# Prove It Works

Xác minh mọi đầu ra bằng cách kiểm tra trực tiếp thứ thật: chạy tính năng, đọc giá trị thực tế, kiểm tra diff. Các dấu hiệu thay thế (mtime của file, báo cáo tự chấm, đầu ra từ cache, "it compiles") không được tính. Khi một kiểm tra trượt, hãy nghi ngờ phương pháp quan sát trước khi nghi hệ thống.

Viết script cho bước kiểm tra khi có thể. Một script tất định chạy lại được phép so sánh luôn tốt hơn một lần nhìn lướt. Giữ đầu ra của nó ở nơi con người thấy được, và chỉ commit nó khi chuỗi ghi chép phải kiểm toán được về sau.
