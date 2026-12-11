### Tương đương hiển thị (Visual parity)

**Bạn làm chủ độ tương đương chính xác tới từng pixel. Baseline là đặc tả. Bạn không chạm vào nó.** Độ tương đương được xác minh bằng so sánh ảnh (image diff), không bằng mắt thường.

1. Thiết lập baseline trước tiên, trước bất kỳ đợt di trú nào: một bộ kiểm thử hồi quy hình ảnh chụp màn hình component hiện tại qua các trạng thái của nó, cộng thêm bản đích khi đối chiếu hai bản cài đặt. Không baseline, không tuyên bố tương đương. Đây là điều kiện tiên quyết mang tính chặn, không phải việc làm sau.
2. Các điều khoản chống đi đường tắt, nêu rõ và giữ vững: không sửa bộ kiểm thử, không can thiệp baseline, không tái cấu trúc component chỉ để diff pass. Nếu baseline trông sai, dừng lại và hỏi, đừng tự sửa nó.
3. Di trú từng component một. Song song hóa qua các worktree, mỗi component một owner (skill nguyên tắc **separate-before-serializing-shared-state**). Các phần tử dùng chung di trú trước như một pha chặn.
4. Xác minh từng component so với baseline bằng so sánh ảnh trên bề mặt tương ứng qua skill điều khiển. Một diff khác không là trượt. Điều tra độ lệch pixel. Chạy `/loop` cho từng component cho tới khi diff bằng không.
5. Chạy **Opening a PR** cho từng component hoặc từng lô an toàn.

**Reply:** các component đã di trú, kết quả diff cho từng cái, vị trí bộ kiểm thử baseline, những gì còn lại.
