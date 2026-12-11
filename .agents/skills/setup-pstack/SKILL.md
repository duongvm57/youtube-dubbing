---
name: setup-pstack
description: Cấu hình model mà pstack dùng cho từng vai trò và ở ngân sách suy luận nào. Phát hiện các model khả dụng của bạn và ghi một quy tắc luôn áp dụng để ghi đè mặc định của skill. Dùng cho /setup-pstack, "configure pstack models", "pstack budget", hoặc thay đổi lựa chọn model của pstack.
---

# Setup pstack

Ghi `~/.cursor/rules/pstack-models.mdc`, một quy tắc luôn áp dụng đặt model của pstack theo từng vai trò.

## Steps

### 1. Detect available models

Liệt kê các slug model bạn có thể truyền cho một `Task` subagent trong phiên này. Đó là nguồn đáng tin cậy. Nếu Cursor cũng cung cấp một API hoặc CLI liệt kê các model người dùng được cấp quyền, ưu tiên nó để đầy đủ hơn. Nếu không phát hiện được slug nào, nhờ người dùng dán các slug họ có quyền truy cập. Không bao giờ ghi một slug thật mà bạn chưa xác nhận là khả dụng. Các bí danh `inherit-parent` và `auto` luôn hợp lệ dù chúng không phải là slug được phát hiện.

### 2. Load current state

Bảng ánh xạ vai trò sang model mặc định có hình dạng quy tắc ở bước 5 bên dưới. Nếu `~/.cursor/rules/pstack-models.mdc` đã tồn tại, đọc nó và coi dòng `# budget` cùng các giá trị vai trò của nó là lựa chọn hiện tại. Ngược lại bắt đầu từ các mặc định đó. Một dòng mà vai trò không có trong bước 5, như `hardest tasks`, `architect runners`, `reflect tooling`, hoặc `why investigators`, đến từ một vai trò đã nghỉ hưu. Hãy bỏ nó đi.

Các mặc định cũ hơn đặt một model Gemini khác, rồi `gemini-4-neon-high`, vào ghế hội đồng. Vì vậy trong mọi quy tắc, một mục `gemini-4-neon-high`, hoặc một mục `gemini-4-*` khác `gemini-4-neon-*`, ở vai trò hội đồng (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`) là một mặc định cũ. Mỗi mục như vậy trở thành `gemini-4-neon-xhigh`. Một mục Gemini 4 Neon ở bất kỳ mức nào khác là lựa chọn của người dùng và được giữ nguyên. Cho người dùng biết bạn đã thay những mục nào.

Một quy tắc không có dòng `# defaults: 3` đến từ bản setup cũ hơn. Bản setup đó ghi một dòng cho mọi vai trò, nên một số giá trị của nó là mặc định cũ chứ không phải lựa chọn. Trước bước 3, thay thế các giá trị sau:

- Một danh sách `arena cross-judge pool` gồm đúng một mục `claude-fable-*`, một mục `claude-opus-*`, và một mục `gemini-*`, theo bất kỳ thứ tự nào, lấy danh sách ở bước 5 của vai trò đó. Fable và Opus cùng một vendor, nên mục Fable chỉ có thể chấm ở đúng nơi mục Opus cũng chấm được.
- Một dòng `# budget: unlimited` trở thành `large`, vì không vai trò nào chạy vượt quá `xhigh`.
- Nếu quy tắc cũng không có dòng `# defaults: 2`, một slug cũ là slug khớp với `grok-*`. Một slug cũ trong `feature, refactoring`, `bug-fix`, `perf-issue`, `hillclimb`, hoặc `swarm workers` lấy mặc định bước 5 của vai trò đó. Trong vai trò hội đồng (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`), một danh sách gồm đúng một mục `claude-opus-*` và một slug cũ, theo bất kỳ thứ tự nào, lấy danh sách bước 5 của vai trò đó. Trong mọi danh sách khác, mỗi slug cũ trở thành `claude-opus-5-5-high-fast`.

Mọi giá trị khác là lựa chọn của người dùng và được giữ nguyên, bao gồm cả slug cũ ở bất kỳ vai trò nào khác và mọi giá trị `inherit-parent` hoặc `auto`. Cho người dùng biết bạn đã thay những giá trị nào.

### 3. Budget, map, and confirm

**(a) Hỏi ngân sách.** Ưu tiên AskQuestion hơn văn bản tự do. Đưa ra ba lựa chọn này với đúng nhãn nguyên văn, và nêu ngân sách hiện tại khi quy tắc có ghi nhận. Khi chưa có quy tắc, nói rằng `large` khớp với mặc định của skill.

- `large — xhigh reasoning`
- `medium — high reasoning`
- `small — medium reasoning`

**(b) Áp dụng nó.** Xây dựng bảng làm việc từ mặc định của skill, và ở lần chạy lại giữ bất kỳ vai trò nào bạn đã đổi theo họ, danh sách, hoặc bí danh (`inherit-parent`, `auto`). Các họ là những họ được định nghĩa ở Phase A của skill **arena**, vì vậy Fable là một họ riêng. Mỗi vai trò có một mức nỗ lực đích, bằng mức nỗ lực mặc định của nó dịch chuyển theo ngân sách. `large` giữ nguyên nó, `medium` hạ xuống một bậc, và `small` hạ xuống hai bậc, trên thang `xhigh` > `high` > `medium` > `low`. Không vai trò nào chạy vượt quá `xhigh`, và mục tiêu ở đáy thang thì đứng yên tại đó. Hầu hết mặc định nằm ở `xhigh`, và mỗi nhãn ngân sách nêu nơi chúng đáp xuống. Đặt token mức nỗ lực của mọi slug thật trong vai trò, bao gồm các mục hội đồng, về mức đích của vai trò đó. Token mức nỗ lực là token cuối cùng, hoặc token đứng trước hậu tố `fast`. Nếu kết quả không phải một slug phát hiện được, dùng slug phát hiện được cùng họ có mức nỗ lực cao nhất ở mức đích hoặc thấp hơn, nếu không đánh dấu vai trò là cần lựa chọn. `inherit-parent` và `auto` không thay đổi. Vì vậy `medium` đổi `claude-opus-5-5-xhigh-fast` thành `claude-opus-5-5-high-fast` và `claude-opus-5-5-high-fast` thành `claude-opus-5-5-medium-fast`, còn `small` đổi chúng thành `claude-opus-5-5-medium-fast` và `claude-opus-5-5-low-fast`. Opus 5.5 luôn chạy slug `-fast` của nó, nên mọi giá trị Opus 5.5 kết thúc bằng `-fast`. Fable 5.2 và Gemini không có slug fast, nên không bao giờ viết nó. Các slug Gemini 4 Neon chạy từ `low` tới `xhigh` không có slug `max` hay `fast`, nên ghế của nó chạy ở `gemini-4-neon-xhigh`, slug cao nhất của nó. Một mục Gemini 4 Neon trong vai trò hội đồng lấy mức đích riêng của nó là `xhigh` dịch chuyển theo ngân sách, nên `large` giữ `gemini-4-neon-xhigh`, `medium` ghi `gemini-4-neon-high`, và `small` ghi `gemini-4-neon-medium`.

**(c) Hiển thị các vai trò và xác nhận.** Hiển thị mọi vai trò kèm model của nó, đánh dấu bất kỳ slug thật nào không có trong tập phát hiện được là cần lựa chọn. Cũng liệt kê từng dòng mà bước 2 đã bỏ. Hỏi liệu có chấp nhận nguyên trạng hay muốn đổi vai trò cụ thể nào, cung cấp các model phát hiện được ở mức `xhigh` trở xuống cộng `inherit-parent` và `auto` (cả hai đều có nghĩa: vai trò này chạy trên model của cuộc chat cha, đó là cách người dùng Auto tiếp tục chạy trên Auto) làm các lựa chọn. Ưu tiên AskQuestion hơn văn bản tự do. Với các vai trò hội đồng (arena runners, interrogate reviewers) giá trị là một danh sách, và mỗi mục chạy một subagent, bao gồm cả mục bí danh, nên độ dài danh sách quyết định số lượng. `arena cross-judge pool` cũng là một danh sách, nhưng Arena chỉ chạy một judge. Nó chỉ thử các giá trị từ vendor khác với vendor của cha, theo thứ tự danh sách, nên hãy sắp xếp theo độ ưu tiên. Fable và các model Claude khác thuộc cùng một vendor. Một giá trị `inherit-parent` hoặc `auto` không bao giờ làm judge. `swarm workers` là model mặc định cho mọi worker trừ khi một cuộc đua hay so sánh gán model khác cho từng nhánh.

### 4. Validate

Mọi slug thật được ghi phải nằm trong tập phát hiện được và ở mức `xhigh` trở xuống. `inherit-parent` và `auto` luôn đạt. Nếu một slug thật được chọn không khả dụng, dừng lại và hỏi lại.

### 5. Write the rule

Ghi `~/.cursor/rules/pstack-models.mdc` với `alwaysApply: true`, dòng `# defaults: 3`, một dòng `# budget` kèm nhãn đã chọn và mức nỗ lực mà nhãn đó nêu, và mỗi vai trò một dòng, dùng đúng các nhãn mà poteto-mode dùng. Ghi đè toàn bộ file để các lần chạy lại có tính lũy đẳng. Hình dạng:

```
---
description: pstack per-role model choices (overrides skill defaults)
alwaysApply: true
---
# pstack model configuration. One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (omit Task `model` and spawn `generalPurpose`). Alias entries in a panel list still count toward its fan-out.
# defaults: 3
# budget: large (xhigh)
feature, refactoring: claude-opus-5-5-xhigh-fast
bug-fix: claude-opus-5-5-xhigh-fast
perf-issue: claude-opus-5-5-xhigh-fast
hillclimb: claude-opus-5-5-xhigh-fast
judgment and prose: claude-opus-5-5-xhigh-fast
arena runners: claude-fable-5-2-high, claude-opus-5-5-high-fast, gemini-4-neon-xhigh
arena cross-judge pool: claude-opus-5-5-high-fast, gemini-4-neon-xhigh
swarm workers: claude-opus-5-5-high-fast
interrogate reviewers: claude-fable-5-2-high, claude-opus-5-5-high-fast, gemini-4-neon-xhigh
```

### 6. Confirm

Báo cho người dùng rằng quy tắc đã được ghi và nó áp dụng cho các phiên mới. Chạy lại skill này sẽ cập nhật nó.

### 7. Offer a verification skill (optional)

Kiểm tra xem dự án đã có cách điều khiển ứng dụng thật để chứng minh chưa (một skill `verify-*`, hoặc một bộ kiểm thử sẵn có). Nếu chưa, đề nghị một lần: "want a project-local verification skill, so agents can drive the app the way a user does and prove changes work? I can generate one with /create-verification-skill." Nếu đồng ý, gọi `/create-verification-skill` (phân giải ở bất kỳ nơi nào pstack được cài: workspace, user, hoặc plugin). Nếu không, đi tiếp mà không ép.

### 8. Offer a formal verification skill (optional)

Kiểm tra xem dự án đã có sẵn một skill kiểm chứng hình thức chưa (một skill dự án chạy bộ kiểm tra mô hình, chứng minh, hoặc bộ kiểm chứng khác trên mã nguồn). Nếu chưa, đề nghị một lần: "want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with /create-formal-verification-skill." Nếu đồng ý, gọi `/create-formal-verification-skill` (phân giải ở bất kỳ nơi nào pstack được cài: workspace, user, hoặc plugin). Nếu không, đi tiếp mà không ép.
