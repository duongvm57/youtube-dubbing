---
name: correct
description: "Tìm những lỗi mà agent liên tục lặp lại trong repo này và làm cho từng lỗi trở nên bất khả thi. Thử kiến trúc trước, rồi kiểu, rồi lint có thông báo lỗi nêu rõ cách sửa, rồi test, và viết tài liệu cuối cùng. Chứng minh từng kiểm tra đều trượt trên một lỗi thật trong quá khứ. Lặp lại mỗi khi người vận hành chỉnh sửa bạn. Dùng cho /correct."
disable-model-invocation: true
---

# Correct

Người vận hành liên tục phải chỉnh các agent trong repo này vì cùng một nhóm lỗi. Sửa đổi repo sao cho agent tiếp theo không thể mắc lại chúng.

Giả định mọi người đóng góp đều là một agent chỉ nhìn thấy các file nó mở, sao chép ví dụ gần nhất, và đi theo con đường ngắn nhất biên dịch được. Thiết kế repo sao cho một thay đổi trông đúng từ một file cũng đúng cho toàn bộ repo.

## Find the mistake classes

Trước tiên, đọc các commit gần đây, lượt revert, bình luận review, file chỉ dẫn agent, và các comment giải thích giải pháp chắp vá. Nhóm các lỗi thành từng lớp. Một lớp được tính khi nó đã xảy ra hai lần.

## Fix each class at the highest level that works

1. **Loại bỏ bằng kiến trúc.** Giao mỗi phần trạng thái cho một chủ sở hữu duy nhất và mỗi tác vụ một cách được hỗ trợ duy nhất. Ẩn phần nội bộ để import sai sẽ trượt. Thay các danh sách đồng bộ thủ công bằng một nguồn sự thật duy nhất. Xóa cách cũ và mã chết mà agent có thể sao chép.
2. **Cưỡng chế bằng kiểu để không thể viết ra trạng thái sai.** Nếu mã sai vẫn biên dịch được, thêm một lint hoặc kiểm tra CI mà thông báo lỗi nêu đúng tên file, kiểu, hoặc hàm cần dùng thay thế. Nếu mẫu đó đã phổ biến sẵn, chỉ báo trượt khi thay đổi thêm mới.
3. **Kiểm thử hành vi.** Sửa hoặc xóa bất kỳ bài test nào vẫn pass khi hành vi nó kiểm tra bị hỏng, hoặc trượt khi chỉ nội bộ thay đổi.
4. **Viết tài liệu hoặc quy tắc cho agent sau cùng, chỉ cho các quyết định phán đoán.** Không có gì trượt khi agent bỏ qua chúng.

## Fix and prove

Sau đó sửa các lớp thường gặp nhất ngay bây giờ, mỗi lớp một commit. Chứng minh từng kiểm tra mới đều trượt trên một lỗi thật trong quá khứ. Chạy cùng một câu lệnh ở cục bộ và trên CI. Ngoại lệ đặt ngay trên dòng vi phạm kèm lý do, ngày hết hạn, và phê duyệt của con người.

## Keep the rule table

Cuối cùng, duy trì một bảng trong file chỉ dẫn agent ghép cặp từng quy tắc với thứ cưỡng chế nó. Khi người vận hành chỉnh bạn, sửa lỗi và thêm quy tắc. Nếu quy tắc đã có sẵn ở đó mà không có gì cưỡng chế nó, đó là lỗi lặp lại, nên hãy sửa ở tầng cao nhất có thể trong cùng một thay đổi. Bỏ một quy tắc khi lỗi của nó không còn xảy ra được nữa.

**Reply:** từng lớp lỗi kèm bằng chứng, tầng bạn đã chọn, và lý do tầng cao hơn không áp dụng được.
