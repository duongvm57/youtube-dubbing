---
name: blast-radius
description: "Tìm xem một thay đổi có thể làm hỏng thứ gì ở nơi khác trước khi ship, vượt ra ngoài diff, và chứng minh một sự thật duy nhất khiến nó an toàn bằng cách chạy mã thật thay vì viết diễn giải. Dùng cho 'blast radius of X', 'what could this break', hoặc review một diff nhỏ bạn chưa tin."
disable-model-invocation: true
---

# Blast radius

Tìm xem một thay đổi làm hỏng thứ gì ở nơi khác, trước khi nó ship. Dùng cho "blast radius of X", "what could this break", hoặc review một diff nhỏ bạn chưa tin tưởng.

Bạn đồng hành của `how` và `why`. `how` cho bạn biết mã đang làm gì. `why` cho bạn biết vì sao nó có hình dạng đó. Blast radius cho bạn biết nó làm hỏng gì ở nơi khác.

Liệt kê các nơi gọi không phải là công việc này. Agent có thể grep chúng trong một giây. Công việc là những chỗ hỏng mà grep sẽ không cho bạn thấy.

## Don't trust your own writeup

Một bài phân tích blast-radius nghe có vẻ đúng thì vô giá trị. Nó đọc rất thuyết phục bất kể có đúng hay không. Vì vậy đừng trả về bài phân tích xuông. Tìm một hoặc hai sự thật mà toàn bộ thứ đó phụ thuộc vào và chứng minh chúng bằng cách chạy mã.

### How sure are you

Với mỗi sự thật mà sự an toàn của thay đổi phụ thuộc vào, đưa nó xuống sâu nhất có thể theo danh sách này với chi phí rẻ, và nói rõ nó dừng ở bước nào.

1. Bạn nói vậy. Tự nó là vô giá trị.
2. Bạn chỉ vào dòng mã. Một `file:line` thật, hoặc mã nguồn của chính thư viện.
3. Bạn chỉ ra trường hợp xấu không thể xảy ra. Bạn đi qua lỗi từng bước một và nó không chạm tới được.
4. Bạn đã chạy nó. Một script hoặc bài test gọi đúng mã thật và nổ lỗi ồn ào nếu bạn sai.
5. Bạn tái hiện nó trong ứng dụng đang chạy.

Bước 4 thường là một script nhỏ import đúng thư viện mà ứng dụng ship và gọi chính xác hàm bạn đang lo ngại.

## Steps

1. Đọc thay đổi. Diff, các symbol nó thêm, đổi và xóa, và những gì nó nay làm khác đi, bao gồm phần mà diff không viết thẳng ra. Kéo PR và các commit của nó.
2. Tìm một sự thật duy nhất khiến nó an toàn. Hầu hết các thay đổi trông rủi ro lại an toàn nhờ một sự thật duy nhất, như "lệnh gọi này chỉ bỏ các mục cache vốn đã chết và không làm gì khác". Tìm sự thật đó. Nếu nó đúng, hầu hết các ca rủi ro được giải tỏa ngay lập tức. Dành thời gian ở đây, không phải cho một danh sách dài các khả năng mơ hồ.
3. Nhìn ở nơi grep dừng lại. Đọc mã nguồn thư viện bạn gọi, và kiểm tra phiên bản đang ghim cùng mọi bản vá cục bộ. Xác định khi nào mọi thứ chạy: microtask, unmount và teardown, Solid so với React. Lần theo những thứ tìm kiếm symbol bỏ sót: JSON mà API trả về, một cột DB, một định dạng truyền dẫn, ngôn ngữ khác đọc cùng chuỗi byte đó, một feature flag, mã nằm cách ba bước gọi về sau.
4. Trung thực với từng rủi ro. Đưa ra xác suất xảy ra thực tế và cái giá thực tế nếu nó xảy ra. Giữ các rủi ro bạn xác nhận. Liệt kê riêng những mục bạn đã kiểm tra và loại trừ. Trích dẫn một `file:line` thật, một tìm kiếm không ra gì vẫn là một câu trả lời, và không bao giờ bịa ra nơi gọi hay API.
5. Chứng minh sự thật duy nhất đó. Viết một script hoặc bài test chạy mã thật, chạy nó, và dán những gì đã xảy ra.
6. Với thay đổi lớn hoặc rộng, chạy nó như một `arena`. Hỏi nhiều hơn một model cùng một câu hỏi và gộp các câu trả lời. Các model khác nhau bắt được các lỗi thật khác nhau.

## What to hand back

- **What it does.** Những gì thay đổi, bao gồm phần không hiển nhiên.
- **The one fact it's safe because of.** Phát biểu nó, nói bạn đưa được nó tới bước nào, và trình bằng chứng. Nếu không chứng minh được, ghi unproven.
- **Risks.** Mỗi mục nêu rõ cách nó hỏng, `file:line`, mức độ dễ xảy ra và nghiêm trọng ra sao, và cách kiểm tra. Dán bằng chứng cho những mục quan trọng.
- **Cleared.** Những gì bạn đã kiểm tra và vì sao nó ổn.
- **Before you merge.** Bài test hoặc bản tái hiện rẻ nhất bắt được lỗi thật, bao gồm script bạn đã viết.

Viết qua `unslop`, trích dẫn mã thật, và tước bỏ mọi thông tin riêng tư trước khi đưa ra bất kỳ nơi công khai nào.

**Reply:** bài phân tích ở trên, với một sự thật an toàn được chứng minh hoặc đánh dấu unproven.
