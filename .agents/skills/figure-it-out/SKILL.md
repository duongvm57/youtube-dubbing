---
name: figure-it-out
description: "Thiết kế một playbook có thể kiểm toán khi không có playbook hẹp nào khớp: một đợt di trú lớn, một thay đổi nhiều phần tham vọng, hoặc công việc con người xem lại sau khi rời đi. Co giãn độ chặt theo tác vụ, chạy vòng lặp giả thuyết và ghi log quyết định. Dùng cho /figure-it-out hoặc 'figure it out'."
disable-model-invocation: true
---

# Figure it out

Khi tác vụ không khớp playbook nào, hãy thiết kế một cái. Sản phẩm bàn giao trước bất kỳ dòng mã nào chính là bản thân quy trình: một chuỗi pha co giãn độ chặt theo tác vụ, chạy theo phương pháp khoa học, và để lại một chuỗi quyết định mà con người có thể kiểm toán sau khi quay lại.

## Start

Mở một danh sách todolist mà mục đầu tiên là đọc mục Principles của skill **poteto-mode**. Sau đó thêm các pha bên dưới thành các mục todo.

## Phase A: Frame

Nắm chắc thực tế trước, rồi mới cam kết. Đừng bắt đầu lượt chạy cho tới khi bạn nêu được:

- Định nghĩa hoàn thành dưới dạng một vị từ có thể bác bỏ được (skill nguyên tắc **prove-it-works**).
- Phạm vi, đã định lượng: số đơn vị ước lượng và công sức, cộng các điểm chặn mà bước khảo sát làm lộ ra.
- Mức độ chặt, nghiêng về cao. Cửa một chiều và bán kính ảnh hưởng lớn nhận mức cao hơn. Các bước đảo ngược được ít rủi ro nhận mức thấp hơn. Độ chặt là cổng kiểm tra và tạo tác, không phải "cố gắng hơn".

Trình bày phần đóng khung và các đánh đổi trước khi cam kết vào một lượt chạy dài. Công việc đảo ngược được thì tiến hành luôn (skill nguyên tắc **never-block-on-the-human**), nhưng một lượt chạy nhiều giờ xứng đáng một mốc kiểm tra.

## Phase B: Design the workflow

Phân rã thành các đơn vị nguyên tử, land được độc lập. Sắp xếp ẩn số rủi ro nhất lên trước. Phần khung và xác minh đi trước tính năng (skill nguyên tắc **foundational-thinking**).

- Xây dựng bộ kiểm chứng trước khi làm, với baseline chụp từ trạng thái trước thay đổi, để bước kiểm tra đọc như "giá trị cũ so với giá trị mới".
- Với các quyết định thiết kế cửa một chiều, chạy skill **architect** (nó chạy **arena**). Bỏ qua nó cho công việc cơ học đã có hình dạng cụ thể. Một vòng arena thứ hai trên một thiết kế đã chốt là làm quá phức tạp (skill nguyên tắc **laziness-protocol**).
- Quyết định phần nào phân tán. Chỉ song song hóa dọc theo các đường ranh, và cấp cho từng worker worktree hoặc nhánh riêng của nó (skill nguyên tắc **separate-before-serializing-shared-state**). Đừng phân tán quá đà. Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents của skill **poteto-mode**.
- Viết danh sách các pha đã thiết kế ra. Danh sách đó chính là thứ con người review.

Sau đó thực thi thiết kế. Thêm các bước của nó vào danh sách todolist dưới dạng các mục cụ thể nằm giữa mục Phase C và Phase D. Chạy từng bước dưới kỷ luật vòng lặp của Phase C, và đan cài log của Phase D xuyên qua chúng, mỗi khi một bước land ghi một dòng, thay vì dồn cả chuỗi ghi chép đến cuối.

## Phase C: Run the loop

Mỗi đơn vị là một thí nghiệm. Nêu giả thuyết, thực hiện thay đổi nhỏ nhất, đo đối chiếu vị từ trên tạo tác thật, giữ lại nếu nó tiến gần hơn, revert nếu không. Áp dụng skill nguyên tắc **sequence-verifiable-units**, xác minh từng đơn vị trước khi bắt đầu đơn vị kế tiếp thay vì gom kiểm tra vào cuối.

- Xác minh bằng cách kiểm tra tạo tác, không bao giờ tin báo cáo tự chấm. Khi thứ gì đó pass quá dễ, hãy nghi ngờ phương pháp quan sát trước khi nghi hệ thống.
- Ghép cặp công việc ủy thác với một judge. Nếu một worker lách cổng kiểm tra, đặt lại và siết hợp đồng. Nếu chính cổng kiểm tra sai, sửa cổng trong thay đổi riêng của nó thay vì đi vòng qua nó.
- Phán quyết là VERIFIED, NOT VERIFIED, hoặc INCONCLUSIVE. Inconclusive không phải là pass. Đừng che giấu kết quả âm.

## Phase D: Keep the audit trail

Ghi log lượt chạy qua skill **show-me-your-work**. Công việc của figure-it-out thường đủ lớn để commit chuỗi ghi chép sao cho người review đọc được trong PR. Chuỗi ghi chép cộng với diff là thứ giúp con người quay lại và tin vào công việc.

## Phase E: Verify and hand back

Kiểm tra toàn bộ đối chiếu với vị từ Phase A trên sản phẩm thật, không chỉ trên bộ kiểm thử. Mã hóa mọi chỉnh sửa lặp lại thành một cổng kiểm tra, quy tắc lint, bước kiểm tra, hoặc script (skill nguyên tắc **encode-lessons-in-structure**).

**Reply:** playbook bạn đã thiết kế, mức độ chặt và lý do, đường dẫn chuỗi quyết định, những gì đã xác minh với vị từ, và những gì vẫn còn mở.
