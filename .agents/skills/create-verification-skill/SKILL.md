---
name: create-verification-skill
description: "Tạo một skill kiểm chứng cục bộ của dự án điều khiển ứng dụng theo cách người dùng thật sử dụng — mọi ngôn ngữ, framework hoặc nền tảng. Dùng cho /create-verification-skill, \"make a control skill for this repo\", hoặc khi một dự án chưa có cách kịch bản hóa để chứng minh hành vi UI/CLI/dịch vụ."
disable-model-invocation: true
---

# Create a verification skill

Mọi dự án nghiêm túc đều cần một cách kịch bản hóa để điều khiển ứng dụng thật và chứng minh hành vi: khởi chạy nó, thao tác một tính năng như người dùng thật, và thu thập bằng chứng. Skill này sinh ra thứ đó dưới dạng một skill cục bộ của dự án (`.cursor/skills/verify-<app>/`) may đo cho repo. Bạn viết đầu ra của bộ sinh cho agent tiếp theo, không phải cho con người: nó sẽ được đọc lạnh, giữa chừng tác vụ, bởi một agent chưa từng thấy ứng dụng.

## 1. Interview the repo, not the user

Trả lời những câu sau từ codebase và chỉ hỏi người dùng những gì bạn không thể quan sát:

- **Surface:** người dùng thực sự chạm vào gì? Một web UI, một CLI/TUI, ứng dụng desktop, API, ứng dụng di động, hay thư viện? Một repo có thể có nhiều loại; chọn loại chính và ghi chú phần còn lại.
- **Run:** ứng dụng khởi chạy cục bộ ra sao? Ưu tiên lệnh dev đã tài liệu hóa của chính repo (package scripts, Makefile, README quickstart). Ghi chú cổng, biến môi trường, dữ liệu hạt giống, xác thực.
- **Drive:** agent có thể tương tác với nó bằng chương trình ra sao? Các bộ kiểm thử có sẵn trước — spec Playwright/Cypress, script expect, trợ giúp PTY, endpoint gọi bằng curl, cổng debug. Chỉ sau đó mới chọn công thức chung: trình duyệt/CDP cho web và Electron, bộ tmux/PTY cho CLI/TUI, HTTP thuần cho dịch vụ.
- **Observe:** có thể thu thập bằng chứng nào? Ảnh chụp màn hình, bản ghi terminal, thân phản hồi, log, mã thoát, trạng thái DB.
- **Isolate:** hai thực thể có chạy song song cạnh nhau được không (cổng, thư mục dữ liệu, profile)? Nếu không, nói rõ điều đó trong skill được sinh ra: từ chối điều khiển đôi một thực thể dùng chung tốt hơn là làm hỏng phiên của người dùng.

Nếu bản checkout hiện trạng không build hoặc không khởi chạy được, sửa việc đó trước (hoặc báo cáo chính xác) trước khi sinh skill; một skill viết trên nền hỏng sẽ dạy các bước sai. Khi một tài nguyên thiếu không liên quan chặn khởi động (một thư mục tĩnh mà API không bao giờ phục vụ, một file cấu hình mẫu), skill được sinh ra có thể tạo nó, đánh dấu rõ là phần khung kiểm chứng, và xóa nó khi dọn dẹp.

## 2. Generate the skill

Viết `.cursor/skills/verify-<app>/SKILL.md` có YAML frontmatter (`name: verify-<app>` và một `description` nêu tên ứng dụng, bề mặt, và khi nào cần dùng tới — thiếu frontmatter skill sẽ không bao giờ đăng ký) cùng các mục sau, mỗi mục đều bám sát những gì bước khảo sát thực sự tìm thấy (không để lại placeholder):

- **Launch:** câu lệnh chính xác khởi chạy ứng dụng để kiểm chứng, và cách nhận biết nó đã sẵn sàng (một dòng log, một dấu nhắc). Launch phải đạt trạng thái dùng được từ một thư mục dữ liệu rỗng, bao gồm mọi migration và dữ liệu hạt giống. Sẵn sàng nghĩa là dùng được, không chỉ là một tiến trình có phản hồi. Một kiểm tra sức khỏe cơ sở dữ liệu có thể pass trong khi các script khởi tạo của nó vẫn đang chạy. Bao gồm cả teardown. Với một CLI hoặc TUI vòng đời ngắn thì không có server để giữ sống: launch nghĩa là build binary (hoặc cài phụ thuộc) một lần, rồi khởi chạy từng lượt điều khiển trong phiên PTY hoặc tmux cô lập của riêng nó.
- **Doctor:** một kiểm tra chỉ đọc trả lời câu hỏi "thực thể này có đáng để điều khiển không?" — tiến trình đang chạy, đúng phiên bản/bản build, cổng thuộc quyền sở hữu của ta, xác thực hợp lệ. Một agent chạy bước này đầu tiên bất cứ khi nào thấy điều gì bất thường.
- **Drive:** công thức bộ kiểm thử với selector/lệnh thật từ repo này, không phải ví dụ. Ưu tiên tay nắm ổn định (nhãn ARIA, thuộc tính data, chuỗi dấu nhắc, đường dẫn route) hơn tọa độ và thứ tự tab.
- **Evidence:** thu thập gì để làm bằng chứng và lưu ở đâu. Nêu rõ tiêu chuẩn bằng chứng: đi qua đường đi thật của người dùng, không dùng setter nội bộ hay endpoint chỉ dành cho test; chụp cả hành động lẫn trạng thái kết quả, không chỉ màn hình cuối; xác minh các tác dụng phụ (file đã ghi, dòng đã chèn, tin nhắn đã gửi) song song với những gì hiển thị; chỉ mock ở nơi một ranh giới sản xuất vốn đã cô lập hệ thống ngoài. Khi đường an toàn là dry-run hoặc chế độ test, xác minh những gì nó thực sự bỏ qua bằng cách quan sát (file, mạng, git ref) thay vì tin tên gọi của nó: một số chế độ dry-run vẫn chạm mạng hoặc mở trình duyệt.
- **Cleanup:** cách hạ các thực thể mà lượt chạy đã tạo. Không bao giờ giết theo tên tiến trình; giết đúng thứ bạn đã khởi chạy. Cleanup xóa thực thể và trạng thái nháp, không bao giờ xóa bằng chứng: tạo tác bằng chứng phải sống sót sau teardown, tại vị trí mà skill nêu tên.
- **Helpers:** mọi script mà skill mang theo phải có quyền thực thi và cách gọi nó phải hiện rõ trong thân skill. Một helper mà người đọc phải dịch ngược không phải là helper.

## 3. Seed the feature map

Tạo `.cursor/skills/verify-<app>/features/README.md` cộng một file cho mỗi tính năng hướng người dùng mà bạn xác định được (hướng tới 3-5 tính năng đầu để khởi đầu, từ route, lệnh, menu hoặc tài liệu). Theo đúng hình dạng trong [`references/feature-map-example/`](references/feature-map-example/), gồm một README chỉ mục và một file cho từng tính năng. Mỗi file trả lời, theo góc nhìn người dùng: tính năng đó là gì, đi tới nó bằng cách nào, điều khiển nó bằng bộ kiểm thử ra sao, và trạng thái cuối quan sát được nào chứng minh nó hoạt động. Bốn tiêu đề H2 là `Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, và `Gotchas`. Nếu dữ liệu hạt giống thiếu một điều kiện tiên quyết mà một hành trình cần, hành trình đó báo trượt và lý do đi vào mục `Gotchas` của tính năng đó. Không bao giờ làm yếu hành trình để nó pass. Bản đồ tính năng là nguồn kiểm chứng được bảo trì của repo; một bằng chứng chỉ đi qua một điểm vào thuận tiện là chưa đầy đủ khi bản đồ liệt kê các điểm khác.

## 4. Prove the generated skill before handing it over

Chạy chính chỉ dẫn của nó từ đầu đến cuối một lần: launch, doctor, điều khiển MỘT tính năng đã lập bản đồ (một là đủ; bản đồ tồn tại để các lượt sau phủ phần còn lại), thu thập bằng chứng, dọn dẹp. Sau khi dọn dẹp, xác nhận bằng chứng vẫn tồn tại tại vị trí đã nêu tên — một bước dọn dẹp ăn mất bằng chứng sẽ trượt bước này. Sửa những gì trượt, và chạy bước dọn dẹp đã sinh sau cả mọi lượt thử trượt, để các lần thử hỏng không bỏ rơi tiến trình và cổng. Một skill sinh ra mà chưa từng chạy chỉ là bản nháp, không phải sản phẩm bàn giao. Nếu bạn chứng minh nó trong một môi trường thay thế cho đích thật (container thay cho VM mới, stack cục bộ thay cho từ xa), liệt kê mọi bước thiết lập mà môi trường thay thế đã làm giúp mà đích thật sẽ không làm. Các bước đó giữ trạng thái chưa xác minh cho tới khi một lượt chạy trên đích thật bao phủ chúng.

## 5. Offer the maintenance loop

Trỏ người dùng tới `/maintain-verification-skill` để giữ bản đồ luôn trung thực khi ứng dụng thay đổi. Chỉ gợi ý tần suất nếu họ hỏi.
