---
name: automate-me
description: "Dùng cho \"automate me\", \"create/update/refresh my -mode skill\", \"turn/capture my preferences or working style into a skill\", hoặc khi muốn agent làm việc theo phong cách của người dùng. Phác thảo hoặc chỉnh sửa một skill -mode cá nhân qua create-skill + unslop, tùy chọn khai thác thêm bằng chứng mới từ các transcript gần đây."
disable-model-invocation: true
---

# Automate me

Một quy trình có hướng dẫn để biến các quy ước làm việc của người dùng thành một skill mà các agent sẽ tuân theo. Đầu ra là một skill `-mode` may đo cho họ (ví dụ `jay-mode`, `priya-mode`).

Skill này điều phối ba thứ khác: một lượt khai thác nội tuyến (xem bước 1), `create-skill` tích hợp sẵn của Cursor (soạn thảo), và skill **unslop** (kỷ luật văn xuôi). Nó sắp xếp trình tự cho chúng. Nó không thay thế chúng.

## Flow

### 0. Check for an existing skill

Tìm đệ quy các file `.cursor/skills/**/*-mode/SKILL.md` và `~/.cursor/skills/*-mode/SKILL.md` khớp với handle của người dùng. Các skill chế độ có thể nằm trong một thư mục danh mục cá nhân (`.cursor/skills/<handle>/`), không chỉ ở tầng cao nhất. Nếu đã có một skill tồn tại, xác nhận ý định bằng `AskQuestion` (trừ khi họ đã nói "cập nhật skill của tôi" hoặc tương tự):

- Cập nhật skill hiện có (mặc định cho các lần chạy lại)
- Bắt đầu mới hoàn toàn (hiếm, hỏi lý do trước khi làm)

Chế độ cập nhật thay đổi phần còn lại của quy trình:
- Bước 1 chỉ khai thác lịch sử kể từ lần cuối skill được sửa (`git log -1 --format=%cI <path>`).
- Bước 2 hỏi điều gì đã thay đổi hoặc còn thiếu, không hỏi cần ghi nhận gì từ con số không.
- Bước 4 sửa file hiện có tại chỗ. Giữ nguyên các mục mà người dùng chưa bác bỏ. Chỉnh sửa những mục có bằng chứng mới. Chỉ thêm mục mới cho những quy tắc thực sự mới.

### 1. Mine their history

Định vị các transcript của workspace đang hoạt động trước khi phân tán. System prompt nêu tên thư mục `agent-transcripts/` của workspace. Chỉ dùng đường dẫn đó. Đừng glob xuyên qua `~/.cursor/projects/*/`. Việc đó vượt ranh giới workspace và đọc các cuộc chat riêng tư từ dự án không liên quan.

Khảo sát các cuộc hội thoại agent gần đây trong phạm vi đó để tìm các mẫu lặp lại. Chạy nhiều subagent song song qua các lát cắt lịch sử (ví dụ 2-4 tuần gần nhất, chia thành 3 lát cắt để mỗi lát có đủ tư liệu). Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents của skill **poteto-mode**. Mỗi subagent khai thác lát cắt đọc các transcript từ đường dẫn thuộc phạm vi workspace do cha cung cấp, tìm các tín hiệu bên dưới, và trả về một danh sách có cấu trúc ngắn gồm các mẫu nó thấy kèm con trỏ bằng chứng. Các tín hiệu mặc định đáng săn tìm:

- Sở thích phản hồi (độ dài, giọng điệu, định dạng, các lần chỉnh kiểu "nói đơn giản hơn")
- Thói quen ủy thác (subagent, model, quy trình chuyên biệt, chạy song song)
- Quan điểm xác minh ("xong" nghĩa là gì, unit test so với tái hiện sống, người review)
- Kỷ luật mã nguồn và văn xuôi (phong cách, nguyên tắc được trích dẫn, công cụ lint/format)
- Quy ước quy trình (worktree, commit, PR, công cụ review/merge)
- Sở thích tầng meta (sửa skill giữa chừng tác vụ, đề xuất skill mới)

Đối chiếu chéo qua các lát cắt trước khi nâng một tín hiệu lên thành quy tắc. Các mẫu thấy ở từ 2+ lát cắt trở lên có độ tin cậy cao. Tín hiệu đơn lẻ yếu và thường bị loại bỏ.

### 2. Ask the user directly

Khai thác lịch sử sẽ bỏ sót những ý định chưa từng xuất hiện. Dùng công cụ `AskQuestion` (trắc nghiệm có cấu trúc) thay vì yêu cầu người dùng tự gõ từ đầu.

Hình dạng: một hoặc hai câu hỏi với 4-6 lựa chọn mỗi câu, `allow_multiple: true` cho câu hỏi danh mục. Bắt đầu rộng ("Những mảng nào quan trọng nhất?"), rồi hỏi sâu hơn vào các mảng đã chọn bằng các lựa chọn cụ thể. Sau các vòng có cấu trúc, một câu hỏi chat tự do bắt lại mọi thứ mà các lựa chọn bỏ sót.

Đừng đổ ra 20 câu hỏi.

### 3. Cluster findings

Nhóm các tín hiệu đã tổng hợp vào các mục. Các mục phổ biến (chỉ dùng những gì áp dụng):

- **Response style**: độ dài, giọng điệu, định dạng.
- **Autonomy**: làm tới mức nào không cần hỏi, việc dùng công cụ MCP.
- **Understand first**: tìm tới skill nào khi khoanh phạm vi hoặc điều tra một thay đổi.
- **Subagents**: mặc định, song song hóa, khớp model theo tác vụ, quy trình chuyên biệt.
- **Prose / code discipline**: nguyên tắc, công cụ lint, hướng dẫn phong cách.
- **Review and verify**: quan điểm tái hiện, skill kiểm chứng, công cụ test sống.
- **Process**: git worktree, commit, PR, công cụ review/merge.
- **Skills**: thói quen viết skill, sửa-skill-trước, đề xuất skill mới.

Skill **poteto-mode** cho thấy hình dạng mẫu. Đọc nó để nắm độ chi tiết. Đừng sao chép nội dung của nó. Quy tắc của người dùng không giống quy tắc của poteto-mode.

### 4. Draft the skill

Dùng skill `create-skill` tích hợp sẵn của Cursor để soạn thảo skill. Vị trí đặt:

- Đường dẫn: giữ nguyên danh mục của một skill chế độ đang có. Với chế độ mới, dùng `.cursor/skills/<handle>/<handle>-mode/SKILL.md` khi repo đã có sẵn một danh mục cá nhân cho handle đó. Nếu không, mặc định dùng `.cursor/skills/<handle>-mode/SKILL.md` trong dự án (hoặc `~/.cursor/skills/<handle>-mode/` nếu người dùng thích skill cá nhân).
- Handle: tên gọi hoặc định danh người dùng chọn.
- Frontmatter `description`: kích hoạt theo tên họ + `/<handle>-mode` + "làm việc theo phong cách của họ", không kích hoạt theo từ khóa chung chung như "viết mã" hay "review PR".
- Định dạng frontmatter: tuân theo quy tắc YAML của `create-skill`. Giữ `description` là một giá trị vô hướng YAML duy nhất. Đặt trong ngoặc kép hoặc dùng `description: >-` kèm các dòng tiếp nối thụt lề khi dấu câu hoặc xuống dòng đòi hỏi.
- Frontmatter `disable-model-invocation: true` theo mặc định. Chỉ bỏ khi người dùng nói rõ họ muốn chế độ của mình áp dụng cho mọi lượt.

### 5. Iterate on prose

Áp dụng skill **unslop** và hướng dẫn viết của `create-skill` cho từng dòng.

Đưa bản nháp cho người dùng xem và nhận phản hồi. Dự kiến nhiều vòng chỉnh sửa. Cắt tỉa không thương tiếc. Một skill chế độ không phải là sổ tay hướng dẫn.

### 6. Land it

Làm việc trong một worktree tách từ main. Commit và mở PR. Đừng push thẳng lên main.

## Guardrails

- **Đừng khớp quá mức vào một cuộc hội thoại.** Một sở thích nêu ra một lần rồi mâu thuẫn ở lần khác chỉ là nhiễu. Đòi hỏi nhiều lần xuất hiện trước khi mã hóa nó.
- **Đừng làm màu.** Nhắc lại nội dung của skill khác, bịa ẩn dụ, hay viết văn "bay bổng" cho agent đọc chỉ tốn chi phí mà không có lợi ích. Giữ ở mức vận hành thực tế.
- **Tham chiếu, đừng chép nội tuyến.** Các skill khác mà người dùng dựa vào nên xuất hiện dưới dạng tham chiếu đường dẫn, không dán trích đoạn. Tương tự cho mọi tài liệu nguyên tắc họ duy trì ở nơi khác.
- **Giữ số mục tối thiểu.** Chỉ thêm một mục nếu người dùng có một quy tắc cụ thể, khác mặc định ở đó. "Giao tiếp rõ ràng" không phải là một mục. "Đoạn ngắn. Dùng bảng khi so sánh phương án. Chỉ dùng gạch đầu dòng khi các mục thực sự song song." mới là một mục.
- **Đặt tên quy ước tổng quát.** Dùng "the user" hoặc "the human" trong các câu mệnh lệnh, không dùng tên riêng của tác giả.
- **Đừng ép đối xứng.** Nếu người dùng không có quy tắc quy trình nào đáng ghi lại, bỏ qua hoàn toàn mục Process.

## Evaluation

Một skill `-mode` là đầu ra mang tính chủ quan. Một vòng lặp benchmark test/iterate kiểu `create-skill` không hữu ích ở đây. Kiểm tra cảm nhận với người dùng: nó có đọc giống họ không? Có bỏ sót gì không? Rồi ship.

Chỉ chạy vòng lặp tối ưu hóa description nếu độ chính xác kích hoạt của skill thực sự trở thành vấn đề trong thực tế.

## When not to use

- Người dùng muốn một skill đặc thù theo tác vụ (không phải quy ước làm việc): chỉ cần dùng `create-skill`, không cần khai thác lịch sử.
- Người dùng muốn ghi lại một quy trình hẹp duy nhất (ví dụ "cách tôi viết thông điệp commit"). Đó là một skill thông thường, không phải skill chế độ.
