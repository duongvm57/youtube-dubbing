---
name: maintain-verification-skill
description: "Lượt rà soát định kỳ giữ skill kiểm chứng và bản đồ tính năng của dự án luôn trung thực: các luồng đọc mã nguồn song song theo từng tính năng, một phiên sống điều khiển mọi tính năng, tối đa một PR chứa các hiệu chỉnh đã chứng minh. Dùng cho /maintain-verification-skill hoặc \"audit the verify skill\"."
disable-model-invocation: true
---

# Maintain a verification skill

Một bản đồ tính năng bắt đầu cũ mục ngay khoảnh khắc ứng dụng thay đổi. Skill này là vòng lặp bảo trì cho một skill do `/create-verification-skill` sinh ra (hoặc bất kỳ skill kiểm chứng cục bộ nào có bản đồ tính năng). Đơn vị của độ chặt là từng tính năng, không phải từng câu chữ: phủ mọi file tính năng từ mã nguồn và chạy sống mọi tính năng, mà không cứng nhắc hóa từng gạch đầu dòng.

## Outcomes

Chọn một, và nói rõ cái nào:

- **clean** — mọi tính năng đều được phủ từ mã nguồn và chạy sống; không có gì đáng ship. Không tạo nhánh, không mở PR.
- **changed** — một PR ship các hiệu chỉnh tài liệu, bộ kiểm thử hoặc bản đồ đã được chứng minh.
- **blocked** — độ phủ không thể hoàn tất hoặc một bản sửa đã chứng minh không thể ship an toàn. Nêu chính xác thứ đã chặn nó.

## Edit scope

Chỉ sửa trong thư mục riêng của skill kiểm chứng (SKILL.md của nó, features/, và mọi script bộ kiểm thử nó sở hữu). Không bao giờ sửa mã sản phẩm trong lượt chạy: một hành vi mà bản đồ mô tả nhưng ứng dụng không còn làm nữa hoặc là độ lệch tài liệu (sửa bản đồ) hoặc là hồi quy sản phẩm (báo cáo nó, không che đậy trong tài liệu).

## Pass

0. **Định vị mục tiêu.** Tìm skill kiểm chứng cần bảo trì: skill cục bộ của dự án có các mục launch/drive và một bản đồ tính năng (thường là `.cursor/skills/verify-*/`). Nhiều ứng viên → hỏi chọn cái nào; không có cái nào → dừng lại và trỏ tới `/create-verification-skill` thay vì tự bịa mục tiêu.

1. **Vệ sinh chỉ mục.** Đọc README của bản đồ tính năng và glob các file anh em của nó. Sửa các mục thiếu, thừa, trùng, hoặc chết. Nhẹ nhàng; không sinh bảng kiểm kê thừa.

2. **Đợt đọc mã nguồn.** Một subagent chỉ đọc cho mỗi file tính năng, khởi chạy đồng thời. Mỗi con giải thích "tính năng hướng người dùng này hoạt động ra sao?" từ mã nguồn, gắn cờ các độ lệch tài liệu có khả năng xảy ra kèm trích dẫn, và trả về một công thức xác minh sống ngắn gọn. Agent con không bao giờ điều khiển ứng dụng và không bao giờ sửa file. Khuôn trả về: tóm tắt tính năng / các điểm vào trong mã nguồn / độ lệch có khả năng hoặc không / một công thức.

3. **Đối chiếu tổng hợp.** Mọi file tính năng đều có bản tóm tắt trả về. Gộp các công thức chồng chéo vào càng ít trạng thái ứng dụng càng thực tế. Kiểm tra xác suất các độ lệch được trích dẫn; không chứng minh lại các khẳng định sạch. Quét các thay đổi gần đây để tìm bề mặt hướng người dùng bị thiếu khỏi bản đồ — đòi hỏi một đường dẫn mã nguồn cụ thể trước khi gọi một thứ là bị thiếu.

4. **Lượt chạy sống.** Bắt buộc ngay cả khi mã nguồn trông sạch. Điều phối viên sở hữu toàn bộ việc điều khiển; tuân theo đúng mô hình khởi chạy của chính skill kiểm chứng — một thực thể sống dài được điều khiển tuần tự cho server và UI, hoặc một phiên cô lập mới cho mỗi lượt điều khiển đối với CLI vòng đời ngắn (mục Launch của skill quyết định điều này, không phải mục này). Chạy thử mọi tính năng ít nhất một lần, và giữ ba bất biến xuyên suốt cả lượt chạy bất kể gặp lỗi gì: (1) không bao giờ điều khiển một thực thể mà bạn chưa kiểm tra sức khỏe kể từ lần cuối nó làm điều gì bất ngờ — chạy doctor trước lượt đầu, chạy doctor trên từng phiên mới khi phiên là đơn vị, chạy doctor lại sau bất kỳ lượt trượt nào, và ở nơi doctor không thấy được lỗi (một trạng thái UI bị kẹt trên tiến trình khỏe mạnh), đặt lại về trạng thái đã biết hoặc khởi chạy lại thay vì hy vọng; (2) bằng chứng đã thu thập tính tới lúc đó sống sót qua mọi lần dọn dẹp, được kiểm tra tại vị trí đã nêu tên chứ không giả định; (3) không gì do một lượt điều khiển khởi chạy được sống lâu hơn giá trị dùng của lượt đó — rác từ lượt trượt phải được dọn bất kể phiên bị kẹt, đã thoát, hay dùng chung (với một thực thể dùng chung, dọn rác, không giết thực thể). Một lỗi doctor do độ lệch skill là độ lệch: sửa nó trong phạm vi chỉnh sửa và thử lại một lần — chỉ khởi động lại thứ bản sửa làm mất hiệu lực, không hơn — trước khi gọi lượt chạy là `blocked`. Một tính năng không chạm tới được chỉ là `verified-unreachable` khi có điều kiện tiên quyết cụ thể (xác thực, quyền lợi, HĐH, trạng thái ngoài) và lộ trình đã thử; nếu bản đồ bỏ sót điều kiện tiên quyết đó, đó là độ lệch. Mọi bản sửa bộ kiểm thử từ bước phân loại đều phải chạy sống lại trước khi ship. Teardown cuối cùng diễn ra sau lượt điều khiển cuối của cả lần chạy — bao gồm các lượt chứng minh lại đó — để không thứ gì sống sót sau lượt chạy (bằng chứng giữ lại, theo skill).

5. **Phân loại.** Mô tả góc nhìn người dùng bị sai hoặc thiếu → độ lệch tài liệu, sửa nó. Hành vi đang chạy tốt mà bộ kiểm thử không điều khiển được → lỗ hổng bộ kiểm thử, sửa nó; bản sửa bộ kiểm thử tuân theo cùng quy tắc helper như lúc sinh (script thực thi được, cách gọi ghi trong thân skill). Hành vi ứng dụng thực sự hỏng → lỗ hổng sản phẩm; ghi nhận cho người dùng, giữ nó ngoài PR này.

6. **Ship hoặc dừng.** Với changed: một PR chứa các hiệu chỉnh đã chứng minh, đọc lại từng file đã sửa trước. Với clean hoặc blocked: không mở PR, báo cáo kết quả và độ phủ một cách trung thực.

Giữ ghi chú chạy ngắn gọn (các tính năng đã phủ, điều kiện tiên quyết không chạm tới được, độ lệch đã xác nhận, kết quả) ở vị trí nháp; không commit chúng.
