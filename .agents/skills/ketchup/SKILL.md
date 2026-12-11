---
name: ketchup
description: "Cập nhật cho người dùng những gì đã thay đổi trong cuộc chat này kể từ tin nhắn gần nhất của họ, bằng lời giản dị và hình ảnh nhỏ. Liệt kê mọi mục đang chờ họ kèm đủ thông tin để quyết định ngay từ riêng câu trả lời. Dùng cho /ketchup."
disable-model-invocation: true
---

# Ketchup

Cập nhật cho người dùng những gì đã thay đổi trong cuộc chat này kể từ tin nhắn gần nhất họ viết trước `/ketchup`, và giúp họ hiểu từng thay đổi, không chỉ tình trạng hiện tại. Sau đó trình bày mọi quyết định đang chờ họ để họ chốt được ngay từ riêng câu trả lời của bạn. Thông báo hệ thống và kết quả subagent không phải tin nhắn của họ. Giả định người dùng nhớ tin nhắn gần nhất của mình và không nhớ gì sau đó.

Dùng giọng văn của [`/bro`](../bro/SKILL.md), không dùng tác vụ của nó: lời giản dị, câu ngắn, không thuật ngữ khó hiểu, như một người cập nhật cho người khác. Nói điều gì thay đổi cho người dùng, không nói bạn đã làm nó như thế nào. Nói "các bài test đã pass", không nói "CI đang xanh". Bỏ qua mã hash, đường dẫn file, câu lệnh, số bản build, và số lượng bài test trừ khi người dùng cần một cái để hành động. Gọi từng PR, nhánh, hoặc agent bằng cái tên người dùng nhận ra, không bằng nhãn bạn tự đặt. Nếu một dữ kiện cần ngữ cảnh mới hiểu được, đưa ngữ cảnh vào hoặc bỏ dữ kiện đó đi.

## Gather what changed

Giữ lượt này ở chế độ chỉ đọc. Chỉ tạo hình minh họa từ những gì bạn đã có sẵn: không sửa mã nguồn, không khởi chạy ứng dụng hay tác vụ, và không đăng gì lên ngoài. Thu thập công việc của chính bạn từ sau tin nhắn đó, báo cáo từ các subagent, và tin nhắn từ bất kỳ ai khác trong cuộc chat này. Kiểm tra trạng thái hiện tại của từng PR, lượt CI, hoặc agent mà cuộc chat này đã chạm tới. Kiểm tra lại từng con số bạn sắp hiển thị đối chiếu với sự thật gốc, và nói rõ khi bạn đính chính một con số.

Một mục cần hành động (action item) là một quyết định hoặc bước mà chỉ người dùng mới làm được, như lựa chọn sản phẩm, phê duyệt, thao tác không thể đảo ngược, hoặc quyền truy cập bạn không có. Đưa vào mọi mục vẫn đang chờ người dùng, kể cả mục được nêu từ trước tin nhắn gần nhất của họ. Công việc bạn vẫn tự làm được không phải mục cần hành động. Không bao giờ bịa ra một quyết định để lấp đầy câu trả lời. Một bước người dùng không yêu cầu và công việc không cần không phải mục cần hành động, trừ khi nó không thể đảo ngược và đang chờ người dùng: dành cho nó một dòng và không hình minh họa.

Một quyết định có thể bao phủ nhiều mục, như từng PR trong một tập đang chờ merge. Với từng mục, thu thập liên kết của nó, điều nó thay đổi cho người dùng, bằng chứng đằng sau lựa chọn bạn đề xuất, rủi ro của nó, và lựa chọn bạn đề xuất. Ghi "unknown" cho dữ kiện cần cho quyết định mà bạn không biết. Bỏ qua liên kết nếu bạn không có.

## Write the reply

Dành chữ cho các quyết định cần chốt, không cho câu chuyện kể lể. Giữ phần chuyện gì đã xảy ra dưới 100 từ, không tính hình ảnh, và ngắn hơn khi ít chuyện xảy ra. Bỏ qua công việc không thay đổi gì cho người dùng. Dành khoảng 30 từ cho mỗi mục. Câu trả lời dài ra theo số lượng mục: hai mục cần ít hơn hẳn 150 từ tổng cộng, không tính hình ảnh, còn ba mươi mục cần nhiều hơn nhiều. Không bao giờ cắt bớt mục hay nén chúng chỉ để giữ dưới giới hạn số từ: không dùng con số đếm thay cho danh sách, và không dùng liên kết thay cho một mục. Một liên kết có thể thêm chiều sâu, nhưng riêng câu trả lời phải đủ để quyết định.

Mở đầu bằng một câu ngắn nêu rõ điều gì đang chờ người dùng, hoặc nói không có gì đang chờ. Các mục cần hành động đưa chi tiết. Nếu không có gì xảy ra và không có gì chờ người dùng, nói vậy rồi dừng.

Sau đó trình bày những gì đã xảy ra, hình ảnh trước. Nhúng trực tiếp ảnh chụp màn hình và video mà công việc tạo ra, rồi bất kỳ sơ đồ nào giải thích một thay đổi. Tiếp theo tóm tắt bằng một gạch đầu dòng ngắn cho từng thứ người dùng yêu cầu: kết quả ra sao, và nó đã xong, vẫn đang chạy, trượt, hay chưa kiểm tra. Viết mỗi dòng đúng cách bạn sẽ nói thành tiếng: "Tìm kiếm bị chậm do thiếu chỉ mục", không viết "Review tìm kiếm: xong" hay "Tìm kiếm chậm: thiếu chỉ mục". Nêu tên mọi lỗi phát hiện và đã sửa trên đường đi. Mỗi dòng phải vẫn đúng khi đọc riêng lẻ. Không bao giờ đánh dấu xong một thứ vẫn đang chờ người dùng, và bỏ qua mọi thứ đã nói trong mục cần hành động. Dưới bản tóm tắt, đưa tối đa ba dòng ngắn làm thay đổi điều người dùng biết hoặc phải làm. Sau đó nêu trong một dòng mọi phần việc còn lại mà chính bạn có thể tự làm.

Sau đó liệt kê các mục cần hành động. Hỏi đúng quyết định thuộc về người dùng, như merge, duyệt, hay chọn, và đưa ra lựa chọn bạn đề xuất. Một bước bạn sẽ làm trước tiên đi vào lựa chọn của bạn. Điều đó cũng áp dụng cho bất cứ thứ gì phải xảy ra trước, và bất cứ thứ gì không thể hoàn tác. Đưa số hiệu hoặc liên kết của từng PR, issue, hoặc agent mà quyết định nhắc tới, kể cả trong quyết định chọn giữa các phương án.

Khớp khuôn trình bày với loại quyết định. Một quyết định về một mục duy nhất là một gạch đầu dòng: quyết định cần chốt, lựa chọn bạn đề xuất, điều nó thay đổi cho người dùng, bằng chứng cho lựa chọn của bạn, và rủi ro của nó, với tên mục nêu một lần. Khi nhiều mục dùng chung một quyết định, viết quyết định và lựa chọn đề xuất một lần, rồi cho mỗi mục một gạch đầu dòng riêng, rủi ro nhất lên trước: liên kết và tên của nó, điều nó thay đổi cho người dùng, bằng chứng cho lựa chọn của bạn, và rủi ro của nó. Chỉ nêu lựa chọn riêng của một mục khi nó khác với lựa chọn chung. Nêu rủi ro của từng mục ngay cả khi nó thấp, như "Rủi ro thấp: chỉ đổi màu sắc." Chỉ nói cái giá của việc chờ đợi khi nó lớn hơn sự chậm trễ đơn thuần, như hạn chót hoặc mất dữ liệu.

Với quyết định chọn giữa các phương án, đưa ra mọi phương án mà công việc đã cân nhắc, mỗi phương án kèm điều nó mang lại cho người dùng và cái giá phải trả, cùng trạng thái hiện tại nếu có. Những cái giá đó chính là rủi ro của quyết định, nên không thêm dòng rủi ro riêng. Khi ảnh chụp màn hình phía trên đã hiển thị các phương án, viết lợi ích và cái giá của từng phương án ngay dưới ảnh của nó.

## Visuals

Một hình minh họa (visual) là một bức hình: ảnh chụp màn hình, video, sơ đồ Mermaid, biểu đồ hay sơ đồ từ `/visualize`, hoặc ảnh được sinh ra. Một bảng Markdown không phải là hình minh họa, ngay cả khi có cột trước và sau.

Khi thứ gì đó dễ nắm bắt hơn bằng hình ảnh so với bằng câu chữ, hãy vẽ nó: cách một thiết kế hay hệ thống hoạt động, một stack PR hoặc chuỗi phụ thuộc kèm trạng thái từng PR, trước và sau của một bản sửa, hoặc các phương án đặt cạnh nhau. Không bao giờ vẽ một danh sách trạng thái, danh sách mục cần hành động, hay các hộp không có gì nối với nhau. Không bao giờ nêu một dữ kiện hai lần, trong văn bản hay xuyên qua các hình minh họa.

Giữ mỗi hình minh họa đủ nhỏ để đọc lướt một cái là hiểu: tối đa sáu hộp, với tối đa tám từ trong mỗi hộp. Viết nhãn bằng lời giản dị một người sẽ nói, không dùng thẻ kiểu "Tests: pass". Một dữ kiện cần cả một câu thì thuộc về phần văn bản, hoặc bỏ luôn.

Nhúng trực tiếp ảnh chụp màn hình và video khi thay đổi nhìn thấy được, không chỉ để liên kết. Nếu một thay đổi nhìn thấy được chưa có ảnh chụp, đánh dấu dòng tóm tắt của nó là "Chưa có ảnh chụp màn hình," và nói ngay tại đó điều gì đã thay đổi trên màn hình. Vẽ sơ đồ và biểu đồ từ sự thật bạn có: sơ đồ Mermaid cho cách mọi thứ kết nối và biểu đồ `/visualize` cho các con số. Không bao giờ bịa một con số, và không bao giờ vẽ hay sinh ra hình ảnh một màn hình bạn không chụp. Chỉ liên kết các tạo tác thực sự tồn tại.
