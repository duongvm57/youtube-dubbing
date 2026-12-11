---
name: create-formal-verification-skill
description: "Tạo một skill cục bộ của dự án để kiểm chứng hình thức đoạn mã nơi lỗi gây tốn kém nhất và test khó chạm tới nhất, bằng bất kỳ ngôn ngữ nào, với bất kỳ công cụ kiểm chứng nào phù hợp. Dùng cho /create-formal-verification-skill, \"model-check this race\", \"prove this invariant\", hoặc khi đồng thời, thử lại, máy trạng thái, bộ phân tích cú pháp, hay mã không an toàn cần nhiều hơn test."
disable-model-invocation: true
---

# Create a formal verification skill

Một bài test kiểm tra những trường hợp mà ai đó nghĩ ra để viết. Kiểm chứng hình thức kiểm tra mọi trường hợp trong một phạm vi đã nêu: mọi thứ tự bước trong một mô hình, mọi đầu vào tới một cận, hoặc mọi đầu vào. Skill này tìm phần của repo nơi điều đó quan trọng nhất, kiểm chứng một tính chất của nó, và để lại một skill cục bộ của dự án giúp agent tiếp theo kiểm tra một thay đổi đối chiếu với tính chất đó. Viết skill đó cho một agent đọc lạnh giữa chừng thay đổi và chưa từng thấy công việc của bạn. Người dùng phải có thể tin kết quả và hành động dựa trên nó mà không cần học ngôn ngữ kiểm chứng.

## Choose the target from the code

Trả lời từ codebase, và chỉ hỏi người dùng những gì bạn không thể quan sát. Nếu người dùng nêu tên một khu vực hoặc một lỗi, bắt đầu từ đó.

Một mục tiêu tốt là một cam kết mà mã nguồn đưa ra, nơi một sai sót gây hại cho người dùng và test hiếm khi chạm tới trường hợp làm hỏng nó. Chọn mục tiêu mạnh nhất như vậy trong repo, không phải mục tiêu dễ kiểm chứng nhất.

## Let the question choose the tool

Chọn công cụ trả lời câu hỏi với chi phí thấp nhất: bộ kiểm tra mô hình (model checker), trợ lý chứng minh (proof assistant), bộ kiểm chứng dựa trên SMT, hoặc công cụ khác. Câu hỏi liệu các sự kiện có thể xảy ra theo thứ tự xấu thường hợp với bộ kiểm tra mô hình trên một mô hình nhỏ của thiết kế, và TLA+ là mặc định cho việc đó ở mọi ngôn ngữ. Câu hỏi liệu bản thân mã có hành xử đúng cho mọi đầu vào, như an toàn bộ nhớ, tràn số, hoặc bất biến cấu trúc dữ liệu, thường hợp với bộ kiểm chứng chạy trực tiếp trên mã. Nếu không có bộ kiểm chứng nào chạy trên ngôn ngữ này, hãy nói rõ điều đó, và kiểm thử mã thật bằng các đầu vào được sinh ra, không phải mô hình viết tay của hàm. Một tính chất phải giữ đúng ở mọi kích thước, nơi một cận là chưa đủ, có thể cần một chứng minh. Ưu tiên công cụ mà lập trình viên của repo có thể cài và chạy, và nói cho người dùng biết vì sao bạn chọn nó.

## What makes it good

- **Trung thực với mã nguồn.** Mọi phần của mô hình hoặc chứng minh trỏ tới đoạn mã mà người review có thể mở ra. Thứ mà kiểm chứng coi là một bước không chia nhỏ được là một bước không chia nhỏ được trong mã. Tên gọi lấy từ chính repo này.
- **Có khả năng trượt.** Một bước kiểm tra mà bạn chưa từng thấy nó trượt không chứng minh được gì. Cho thấy từng tính chất trượt trên một biến thể lỗi của đoạn mã nó bảo vệ, như bỏ một chốt kiểm tra hoặc đảo thứ tự một bước.
- **Phát hiện phải giữ nguyên là phát hiện.** Khi mã hiện tại vi phạm tính chất, báo cáo nó kèm phản ví dụ bằng thuật ngữ của mã. Không làm yếu tính chất hay mô hình cho tới khi nó pass, và không sửa mã sản phẩm trừ khi người dùng yêu cầu.
- **Trung thực về phạm vi.** Nêu rõ những gì được kiểm chứng, dưới những cận và giả định nào, và những gì bị bỏ ra ngoài. Một kết quả pass bao phủ mô hình hoặc cận đó, không phải toàn bộ hệ thống.
- **Đọc được mà không cần công cụ.** Phát biểu tính chất và tác hại mỗi thứ trong một câu giản dị. Kể một phản ví dụ thành một chuỗi bước ngắn bằng lời của mã nguồn.
- **Rẻ để chạy lại.** Một câu lệnh duy nhất, phiên bản công cụ tái lập được, và thời gian chạy đủ ngắn để agent tiếp theo dùng nó trên mọi thay đổi liên quan.
- **Giữ đồng bộ với mã nguồn.** Ghi lại từng kiểm tra bao phủ file và hàm nào, cùng commit tại đó bạn xác nhận lần cuối rằng kiểm chứng mô tả đúng chúng. Khi mã được bao phủ thay đổi sau commit đó, agent tiếp theo thấy được rằng kiểm chứng cần xem lại.

## Generate the verify skill

Viết một skill cục bộ của dự án có frontmatter nêu tên khu vực và nói khi nào sử dụng. Thiếu frontmatter, skill sẽ không bao giờ đăng ký. Chỉ từ riêng skill đó, agent tiếp theo phải biết được liệu một thay đổi có chạm vào mã được kiểm chứng không, chạy bước kiểm tra, phân biệt lỗi thật với lỗi mô hình hóa, và cập nhật kiểm chứng khi một thay đổi là có chủ đích. Đặt bản ghi độ phủ và commit đồng bộ vào trong skill, và dặn agent tiếp theo chỉ dịch commit đồng bộ tiến lên sau khi nó xác nhận kiểm chứng mô tả đúng mã tại commit mới. Dùng câu lệnh, đường dẫn và danh từ thật của repo này, không để lại placeholder.

Nếu bước kiểm tra là một mô hình TLA+, dặn agent tiếp theo đọc mọi kết quả bằng skill [`/statechart`](../statechart/SKILL.md) của pstack. Nó hiển thị từng vi phạm bất biến mà bộ kiểm tra tìm thấy dưới dạng đường đi ngắn nhất bằng lời giản dị. Khi kiểm tra pass, `/statechart` vẽ sơ đồ cách hệ thống chuyển giữa các trạng thái. Tham chiếu `/statechart` theo tên. Các câu lệnh, tùy chọn và đường dẫn file của nó thay đổi giữa các bản phát hành và máy khác nhau, nên không sao chép chúng vào skill được sinh ra hay script của nó.

## Prove it before you hand off

Làm theo skill vừa tạo một lần, đúng như agent tiếp theo sẽ làm, trên một thay đổi nháp làm vỡ tính chất trong mã thật. Nó phải bắt được chỗ hỏng đó. Sau đó bỏ thay đổi nháp và xác nhận kiểm tra quay về đúng điểm xuất phát: pass, hoặc chỉ trượt trên các phát hiện bạn sẽ báo cáo. Một skill kiểm chứng chưa từng được chạy chỉ là bản nháp. Nếu skill bỏ sót chỗ hỏng hoặc một bước không chạy, hãy sửa skill hoặc bản kiểm chứng, không sửa thay đổi nháp.

## Hand off

Cho người dùng biết bạn đã kiểm chứng gì, bạn đã dùng công cụ nào và vì sao, các cận, kiểm tra tìm thấy gì bằng lời giản dị, cách chạy nó, và những gì nó không bao phủ. Chỉ gợi ý mục tiêu thứ hai nếu bạn thấy một mục tiêu gần kề. Trỏ người dùng tới `/maintain-formal-verification-skill` để đưa kiểm chứng về đồng bộ sau những thay đổi không kiểm tra lại nó.
