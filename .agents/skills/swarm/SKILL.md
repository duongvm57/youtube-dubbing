---
name: swarm
description: "Phân tán N worker song song, thu gom chúng và trả về một báo cáo. Dùng cho /swarm, 'swarm this', hoặc quét phủ song song, chạy đua, thử thách nhiều chặng và khám phá."
disable-model-invocation: true
---

# Swarm

## Start

Mở một danh sách todolist với một mục cho mỗi pha trước khi khởi chạy bất cứ thứ gì.

1. Frame
2. Fan out
3. Aggregate
4. Report

## Phase A: Frame

1. Nêu vị từ hoàn thành và tạo tác hoặc báo cáo mà swarm phải trả về.
2. Chọn hình dạng. Chia thành các lát cắt, cho N worker chạy đua trên cùng brief giống hệt nhau, hoặc kết hợp cả hai. Với hình dạng chạy đua hoặc kết hợp, tuyên bố `first pass`, `rank all`, hoặc `best-of` trước khi spawn.
3. Chọn model worker từ dòng `swarm workers` trong `~/.cursor/rules/pstack-models.mdc`. Nếu file rule hoặc dòng đó bị thiếu, dùng `claude-opus-5-5-high-fast`. Với `auto` hoặc `inherit-parent`, bỏ qua `model` để các worker chạy trên model cha. Nếu công cụ Task từ chối một slug, dùng mặc định và nói rõ điều đó. Nếu nó từ chối mặc định, dùng slug hợp lệ gần nhất cùng họ từ thông báo lỗi của nó. Với một cuộc đua giữa các model, nêu tên model của từng nhánh ngay từ đầu. Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents của skill **poteto-mode**.
4. Cấp cho từng worker vị trí đầu ra ghi được riêng khi nó cần ghi. Khi các worker xác minh hoặc đo commit, mỗi brief nêu chính xác các SHA. Một brief đo đạc cũng nêu phương pháp (số mẫu, một mẫu là gì, thứ tự). Worker ghi lại cả hai trong kết quả của nó.

## Phase B: Fan out

Spawn toàn bộ N worker trong một tin nhắn với `subagent_type: generalPurpose`, `environment: "cloud"`, `run_in_background: true`, và model ở bước 3, để trống cho `auto` hoặc `inherit-parent`. Chỉ dùng `environment: "local"` khi worker cần truy cập thứ gì đó trên máy tính của người dùng.

Khi một worker phải bắt đầu từ một nhánh đã push không phải mặc định, truyền `cloud_base_branch`.

Mỗi brief phải tự đứng độc lập. Bao gồm mục tiêu, phạm vi, lát cắt hoặc nhánh đua chính xác, cách xác minh, và những gì cần báo cáo. Báo cáo dùng `PASS`, `ISSUES`, hoặc `BLOCKED` kèm bằng chứng. Một worker chứng minh được lỗi thì báo `ISSUES` và liệt kê mọi vấn đề nó chứng minh được, không chỉ vấn đề đầu tiên.

Nếu một worker bỏ cuộc, tiếp tục với N-1 và ghi nhận nó.

## Phase C: Aggregate

Đọc các kết quả cuối cùng. Loại bỏ kết quả không ghi lại các SHA và phương pháp mà brief của nó nêu tên, và spawn lại worker đó một lần. Sau lần trượt thứ hai, ghi nhận một khoảng trống. Một khoảng trống không được tính là pass. Với quét phủ, mọi lát cắt bắt buộc phải có kết quả. Với chạy đua, áp dụng quy tắc chọn đã tuyên bố từ đầu. Dùng first pass, rank all, hoặc best-of. Không dán nguyên bản đổ thô từ worker.

## Phase D: Report

Trả về một báo cáo tổng hợp duy nhất trong chat gồm bảng kết quả, các dòng tóm tắt một dòng cho từng vấn đề, các khoảng trống hoặc ca bỏ cuộc, và quy tắc chạy đua nếu có dùng.
