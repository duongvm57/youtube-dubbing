---
name: ketchup-video
description: "Cập nhật cho người dùng giống /ketchup, kèm một video slide có phụ đề ngắn cho những gì đã xảy ra và các quyết định đang chờ dạng văn bản bên dưới. Dùng cho /ketchup-video."
disable-model-invocation: true
---

# Ketchup video

Làm theo [`/ketchup`](../ketchup/SKILL.md), nhưng trình bày những gì đã xảy ra trong một video có phụ đề ngắn thay cho phần tóm tắt và hình minh họa của nó. Cửa sổ thời gian của nó bắt đầu từ tin nhắn gần nhất người dùng viết trước `/ketchup-video`, không phải trước bất kỳ lệnh `/ketchup` nào trước đó. Việc ghi và kết xuất video, ở bên ngoài repo, là ngoại lệ duy nhất đối với quy tắc chỉ đọc của nó. Câu trả lời gồm câu mở đầu của ketchup, video được nhúng, một dòng nêu mọi phần việc còn lại mà chính bạn có thể tự làm, và các mục cần hành động. Khi video hiển thị các phương án của một quyết định, gọi từng phương án bằng đúng cái tên mà video đặt cho nó. Nếu việc kết xuất trượt, nói rõ trong một dòng và chỉ đưa các quyết định cần chốt.

## Slides

Dùng ảnh chụp màn hình, bản ghi, diff và dữ liệu mà công việc tạo ra, không dùng văn xuôi trong chat kể về chúng. Trước khi vẽ, viết một câu duy nhất mà người dùng nên nhớ mang đi và một dòng cho mỗi slide. Bỏ mỗi slide không làm thay đổi điều người dùng biết. Dùng tối đa 10 slide, và càng ít càng tốt. Không ghi chú nào trong hai thứ đó đi vào câu trả lời.

Mỗi slide nói một ý duy nhất. Xây các slide trên một bức hình chung và biến đổi nó từ slide này sang slide kế tiếp, thay vì cắt sang một hình không liên quan. Một màu sắc hoặc hình khối mang cùng một ý nghĩa trên mọi slide. Trình bày công việc bằng hình ảnh, như cách một hệ thống hoạt động, một stack PR kèm trạng thái từng PR, trước và sau của một bản sửa, hoặc các phương án đặt cạnh nhau. Chỉ vào những gì thay đổi bằng mũi tên, vùng sáng và chuyển động. Một slide không bao giờ là danh sách gạch đầu dòng, danh sách trạng thái, bảng, hay các hộp không có gì nối với nhau.

Giữ chữ ở mức tối thiểu. Đặt mỗi nhãn ngay trên thứ nó gọi tên, bằng lời giản dị một người sẽ nói, không dùng thẻ kiểu "Tests: pass". Không bao giờ chú thích lại điều bức hình đã tự thể hiện, và không bao giờ nêu một dữ kiện hai lần, xuyên qua các slide hay trong phần chữ bên dưới chúng.

Cho thấy kết quả của từng thứ người dùng yêu cầu, và liệu nó đã xong, vẫn đang chạy, trượt, hay chưa kiểm tra. Không bao giờ hiển thị đã xong một thứ vẫn đang chờ người dùng. Cho thấy mọi lỗi phát hiện và đã sửa trên đường đi. Nếu một thay đổi nhìn thấy được không có ảnh chụp màn hình, nói rõ điều đó trên slide của nó và nêu điều gì đã thay đổi trên màn hình. Chỉ vẽ từ sự thật bạn có. Không bao giờ bịa một con số, và không bao giờ vẽ một màn hình bạn không chụp.

## Subtitles

Cho mỗi slide một dòng phụ đề ngắn, khoảng mười từ, nói lên ý chính của nó đúng cách bạn kể cho người dùng, chỉ dựa trên những gì slide đó hiển thị. Nói bức hình có ý nghĩa gì thay vì đọc lại các nhãn trên nó. Đặt phụ đề trong một dải bên dưới slide, cùng chiều cao trên mọi slide và trống trơn ngoại trừ phụ đề, để nó không bao giờ che mất slide. Đặt cỡ chữ nhỏ nhưng đọc được khi video phát ở kích thước khung chat.

## Render

Kết xuất một video ngang không tiếng, như mp4, có chuyển động giữa các slide. Mọi khung hình là chính slide đó, tràn viền từ mép này sang mép kia, nằm phía trên dải phụ đề của nó. Tạo các khung hình từ các slide, không bao giờ bằng cách quay màn hình, và đốt cứng từng phụ đề vào khung hình của slide tương ứng để nó hiện suốt thời gian dừng của slide. Thời gian dừng (hold) là thời gian một slide hiện trọn vẹn trên màn hình, không tính chuyển động vào hoặc ra của nó. Giữ mỗi slide đủ lâu để đọc hết số từ nó thêm vào, ít nhất một giây cho mỗi ba từ. Một slide thêm vào phụ đề của nó và mỗi từ chưa xuất hiện trên slide ngay trước nó, bao gồm cả nhãn nó thay đổi. Slide đầu tiên thêm toàn bộ các từ của nó. Chữ nằm bên trong một ảnh chụp màn hình không tính.

Trước khi nhúng video, kiểm tra file đã kết xuất. Xem một khung hình từ mỗi slide ở kích thước khung chat, và kiểm tra rằng phụ đề đọc được và không che mất gì. Đo từng thời gian dừng bằng cách đối khớp các khung hình của file với slide, không dùng bộ phát hiện khung hình tĩnh vốn đếm cả phần mờ cuối của hiệu ứng fade là tĩnh. Đếm số từ mỗi slide thêm vào so với thời gian dừng đã đo của nó. Sửa mọi slide bạn không đọc kịp trong thời gian đó, kết xuất lại, và kiểm tra lại.
