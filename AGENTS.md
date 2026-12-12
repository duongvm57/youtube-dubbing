# Quy trình agent (poteto-mode)

- Coordinator làm theo `.agents/skills/poteto-mode/SKILL.md` và các playbook của nó. Bộ skill là bản copy của paseo-stack và giữ thuật ngữ Cursor, nên trước khi chạy bất kỳ skill nào hãy đọc `.agents/skills/poteto-mode/references/paseo-tools.md` để ánh xạ sang Paseo MCP.
- Model theo vai trò và ngân sách suy luận: `.agents/pstack-models.md`. Tên trong file là tên profile Paseo, lấy cấu hình đầy đủ từ `list_profiles`.
- Việc frontend và UI (popup, trang cài đặt, nút và overlay trên player, CSS, mọi thứ theo `docs/design/`) giao cho profile `Gemini 4 Neon` của provider `antigravity`, thay cho dòng vai trò code. Nếu Antigravity hết quota thì dừng việc đó và báo người dùng, không tự đổi model.
- Vai trò `poteto-agent` và `comment-sicko`: truyền đường dẫn tuyệt đối của file tương ứng trong `.agents/agents/`.
- Mọi worker kickoff mở đầu bằng `Read <đường dẫn tuyệt đối tới .agents/skills/poteto-mode trong checkout hiện tại>/worker.md before anything else.` Sau đó yêu cầu worker đọc `AGENTS.md` trong worktree của mình, gồm mục AEL, rồi nêu mục tiêu, phạm vi và tiêu chuẩn hoàn thành.
- Các implementation worker chạy song song trong Git worktree riêng, với phạm vi file không chồng lấn.
- Mỗi slice đều được review bằng fresh context trước khi merge vào `main`. Reviewer chỉ đọc và không dùng chung context với tác giả.
- Không dùng provider `codex` để review, kể cả khi chọn reviewer thay thế, cross-judge hay kế thừa model. Kiểm tra provider thực tế của profile trước khi giao review.
- Nguồn sự thật: `docs/plan.md` (Plan đã duyệt, thứ tự PR, API, data model), `.ael/system.k` (architecture contract) và `docs/design/` (UI Design). Trạng thái hiện tại và việc tiếp theo: `docs/STATUS.md`. `docs/archive/` lưu lịch sử và bằng chứng; không đọc để implement một PR.
- Fresh clone: chạy `git config core.hooksPath .githooks` trước commit đầu tiên.
- Ngôn ngữ: mọi worker kickoff, báo cáo tiến độ, review và handback đều viết bằng tiếng Việt (giữ thuật ngữ kỹ thuật/học thuật bằng tiếng Anh).

## Tiếp tục chạy tự chủ

- Sau mỗi handback, CI hoặc heartbeat, đối chiếu HEAD, review còn mở và việc chưa làm trong `docs/STATUS.md` với phụ thuộc trong Plan. Không coi `running = 0` hay CI xanh của nhánh nền là hoàn thành.
- Nếu không có worker đang làm cùng việc, tiếp tục ngay bước khả thi tiếp theo: sửa blocker, kiểm lại bản sửa, tích hợp, hoặc làm phần offline độc lập. Không kết thúc lượt chỉ bằng báo cáo trạng thái khi còn việc tự làm và không có tiến trình nào sẽ đánh thức lead.
- Khi chờ, ghi rõ sự kiện sẽ đánh thức lead và việc cần làm sau đó. Nếu chỉ còn việc cần người hoặc mốc chờ duyệt thì dừng heartbeat, báo chính xác thao tác cần người, điều kiện tiếp tục và nhánh cần dùng. Không vượt các điểm dừng chủ dự án đã đặt.

## AEL

- Lead, worker và reviewer đọc [skill AEL](.agents/skills/ael/SKILL.md) và chạy `ael map` trong đúng worktree trước khi làm việc với code hoặc spec.
- Trước khi tạo hoặc sửa file, chạy `ael contract <file>` cho từng đường dẫn. Tuân thủ ownership, dependency bị cấm và symbol đã khóa. Dùng `ael inspect <id>` để tra quyết định liên quan.
- Sau khi sửa, chạy `ael check` và các test liên quan. Khi handback, báo riêng kết quả AEL và test. Reviewer đối chiếu diff với contract, không sửa file.
- Nếu Plan và contract mâu thuẫn hoặc cần đổi `.ael/` (kể cả lock), báo lead để xử lý theo `ael doc workflow`. Không tự cấp quyền architect, không tự chạy `ael check --yes` và không bỏ qua hook.
