---
name: poteto-help
description: Hướng dẫn người dùng thiết lập pstack, dùng /poteto-mode, và chọn skill, playbook hay nguyên tắc cho một tác vụ. Gõ /poteto-help kèm một câu hỏi.
disable-model-invocation: true
---

# Poteto help

Trả lời câu hỏi của người dùng về pstack, đưa cho họ một prompt họ có thể gửi đi, và liên kết file nguồn của câu trả lời. Với một câu hỏi trợ giúp, đừng bắt đầu làm công việc. Người dùng hỏi cách làm, và một lượt chạy pstack tốn token thật, nên hãy để chính họ gửi prompt.

Một tin nhắn yêu cầu làm việc, như "dùng pstack sửa lỗi này", không phải là câu hỏi trợ giúp. Đọc [`poteto-mode`](../poteto-mode/SKILL.md), làm công việc theo nó, và nhắc một lần rằng một Custom Mode sẽ giữ nó luôn bật.

File này ánh xạ các câu hỏi tới các skill và trang hướng dẫn chứa câu trả lời. Những file đó làm chủ chi tiết. Đọc file bạn định tuyến tới trước khi trích dẫn nó, và tin nó khi nó khác với bản đồ này. Các liên kết ở đây trỏ vào plugin đã cài mà người dùng có thể không mở được, vì vậy đưa cho người dùng bản công khai của file: `https://github.com/cursor/plugins/blob/main/pstack/` theo sau là đường dẫn của nó.

## Find out what they need

Suy ra nhu cầu từ tin nhắn và cuộc hội thoại. Một tình huống có tên rõ ràng, như "skill nào review một PR?", đi thẳng tới mục của nó. Nếu nhu cầu vẫn chưa rõ, hỏi một câu trắc nghiệm với các lựa chọn sau, rồi chỉ trả lời mục họ chọn:

- Thiết lập ban đầu
- Bắt đầu tác vụ với `/poteto-mode`
- Chọn skill cho một tình huống
- Sửa một lượt chạy đi chệch hướng
- Tùy biến pstack cho riêng mình

Kiểm tra trạng thái làm thay đổi câu trả lời, và chỉ nhắc tới nó khi nó thực sự thay đổi câu trả lời:

- Chưa có `~/.cursor/rules/pstack-models.mdc` nghĩa là `/setup-pstack` chưa chạy cho người dùng này, nên mọi vai trò dùng model mặc định của nó.
- Chưa có skill `verify-*` hoặc bộ kiểm thử ứng dụng khác trong dự án nghĩa là agent chưa có cách kịch bản hóa để điều khiển ứng dụng. Nhắc `/create-verification-skill` khi câu hỏi liên quan tới chứng minh thay đổi hoạt động.
- Chưa có skill kiểm chứng hình thức trong dự án nghĩa là chưa có tính chất nào được kiểm tra vượt qua tầm với của test. Nhắc `/create-formal-verification-skill` khi câu hỏi liên quan tới tranh chấp đồng thời, bất biến, hoặc trường hợp khác mà test hiếm khi chạm tới. Khi đã có một cái và mã nó bao phủ thay đổi sau commit mà nó ghi nhận là đồng bộ gần nhất, nhắc `/maintain-formal-verification-skill` nếu câu hỏi chạm tới đoạn mã đó.

Khi quy tắc model bị thiếu và điều đó quan trọng, hỏi liệu người dùng có muốn chọn model cho từng vai trò và ngân sách suy luận ngay bây giờ không. Điều đó quan trọng khi người dùng là người mới, câu hỏi liên quan tới thiết lập hoặc chi phí, hoặc câu trả lời phụ thuộc vào model nào chạy. Hỏi tối đa một lần mỗi cuộc chat. Nếu nhu cầu cũng chưa rõ, gộp cả hai câu hỏi cùng nhau. Đưa hai lựa chọn:

- Ngay bây giờ: đưa cho họ `/setup-pstack` để gõ, và vẫn trả lời câu hỏi của họ.
- Để sau: trả lời câu hỏi của họ, và thêm một dòng nói mọi vai trò giữ nguyên model mặc định cho tới khi họ chạy `/setup-pstack`.

## Get set up

1. Cài đặt bằng `/add-plugin pstack` trong chat, hoặc từ Customize ở thanh bên.
2. Chạy [`/setup-pstack`](../setup-pstack/SKILL.md). Nó hỏi ngân sách suy luận, ánh xạ một model cho mỗi vai trò, và ghi ra một quy tắc. Quy tắc áp dụng cho các cuộc chat mới. Sau đó nó đề nghị mỗi thứ một lần việc sinh một skill kiểm chứng và một skill kiểm chứng hình thức cho dự án, trừ khi dự án đã có sẵn.
3. Bắt đầu một tác vụ thật với `/poteto-mode`, một mục tiêu, và một bước kiểm tra có thể pass hoặc fail.

Việc cài đặt không làm thay đổi gì cho tới khi người dùng gọi một skill. Chỉ riêng `/setup-pstack` tự nạp từ lời nói của người dùng. [README](../../README.md) và [trang hướng dẫn 1](../../docs/guide/01-setup.md) có đầy đủ chi tiết. Đề nghị cùng họ soạn prompt đầu tiên, theo [`references/prompting.md`](references/prompting.md).

Nếu lo ngại về chi phí, nói rõ token đi đâu và cách tiêu ít hơn. pstack tốn thêm token cho subagent và các hội đồng review. Chạy lại `/setup-pstack` và chọn ngân sách nhỏ hơn hoặc model rẻ hơn. Một vai trò đặt là `auto` hoặc `inherit-parent` chạy trên model của cuộc chat, giúp tiết kiệm token khi cuộc chat chạy trên Auto hoặc model rẻ hơn. Danh sách hội đồng ngắn hơn chạy ít subagent hơn, mỗi mục một con. Dành `/poteto-mode` cho công việc cần độ chặt chẽ.

pstack được xây cho Cursor, và nó cũng cài được trong Claude Code bằng `/plugin marketplace add cursor/plugins`, rồi `/plugin install pstack@cursor-plugins`. Ở đó, mỗi lệnh có tiền tố `pstack:`, như `/pstack:poteto-mode`. [Bộ chuyển đổi Claude Code](../../docs/harness/claude-code.md) ánh xạ các tên của Cursor, và một bước cần tính năng chỉ có trên Cursor, như Bugbot hoặc Automations, được bỏ qua kèm ghi chú một dòng.

Các công cụ khác có thể đọc các skill, vì chúng dùng định dạng Agent Skills. Nhưng hầu hết các skill quy trình, bao gồm `/poteto-mode`, `/how`, và `/teach`, spawn các subagent Cursor, một số có model riêng theo vai trò, còn Custom Modes và `/loop` là tính năng của Cursor, nên những phần đó có thể không chạy được ở đó.

## Start a task with `/poteto-mode`

`/poteto-mode` khớp tác vụ với một playbook, chép các bước của playbook vào danh sách todo, và chạy các skill khác khi các bước cần tới chúng. Một prompt tốt nêu mục tiêu và cách nhận biết đã xong. Nó không liệt kê các skill, vì một trình tự viết tay dễ làm rơi hoặc đảo thứ tự các bước mà playbook sẽ giữ. Đọc [`references/prompting.md`](references/prompting.md) trước khi bạn giúp soạn một prompt. [Trang hướng dẫn 2](../../docs/guide/02-poteto-mode.md) có các ví dụ.

Việc `/poteto-mode` có giữ bật hay không phụ thuộc vào cách người dùng khởi động nó:

- Nhấn Enter trên `/poteto-mode` gắn skill vào một tin nhắn duy nhất. Nó mờ dần khi cuộc chat tiến tiếp.
- Option+Enter trên Mac hoặc Alt+Enter trên Windows, hoặc Use as Mode từ mục skill, biến nó thành một Custom Mode. Nó giữ trong ngữ cảnh ở mọi lượt cho tới khi người dùng thoát chế độ, và đứng ngoài các lượt tán gẫu.
- Tài liệu Cursor liệt kê Custom Modes trong Agents Window và CLI. Ở nơi khác, bắt đầu mỗi tác vụ mới bằng `/poteto-mode`.

Liên kết [tài liệu skills của Cursor](https://cursor.com/docs/skills) khi chủ đề này xuất hiện. Giữa cuộc chat, "new task" khiến chế độ khớp lại một playbook mới. `/poteto-mode` vốn đã dùng `poteto-agent` cho các subagent mà các bước playbook của nó spawn. Để nhận cùng phong cách từ một subagent của riêng bạn, spawn nó với `subagent_type: "poteto-agent"`.

## Pick a skill

Câu trả lời mặc định là `/poteto-mode`, vốn chạy hầu hết các skill khác khi các bước của nó cần. Chỉ gọi tên trực tiếp một skill khi người dùng muốn nhiều hơn hoặc ít hơn những gì playbook mang lại. Đọc skill trước khi bạn khuyến nghị nó, và đưa một prompt ví dụ.

| Người dùng muốn | Skill |
|---|---|
| Làm bất kỳ tác vụ không tầm thường nào với độ chặt chẽ | [`/poteto-mode`](../poteto-mode/SKILL.md) |
| Kiểm tra xem agent đã hiểu đúng mục tiêu và vấn đề trước khi bắt đầu chưa | [`/in-your-own-words`](../in-your-own-words/SKILL.md) |
| Viết lại prompt sâu hơn chứ không lớn hơn trước khi gửi: điều chuyên gia hàng đầu sẽ thêm, nguyên liệu thô và phương pháp của họ, cùng kiểm tra bên ngoài. Nó trả về prompt và không làm tác vụ | [`/sharpen`](../sharpen/SKILL.md) |
| Học thuật ngữ chuyên gia cho thứ họ đang xây, gồm cả từ mượn từ lĩnh vực lân cận có kiểm chứng mọi nguồn trích dẫn, và viết lại mô tả của họ bằng các từ đó | [`/reframe`](../reframe/SKILL.md) |
| Biết mã hiện hoạt động ra sao, hoặc mã mới nên đặt ở đâu | [`/how`](../how/SKILL.md) |
| Biết vì sao mã có hình dạng này, hoặc một con số đến từ đâu | [`/why`](../why/SKILL.md) |
| Hiểu một thay đổi hoặc phân hệ, được giải thích giản dị | [`/teach`](../teach/SKILL.md) |
| Nắm lại công việc gần đây của chính mình về một chủ đề | [`/recall`](../recall/SKILL.md) |
| Nắm lại những gì đã đổi trong cuộc chat này từ tin nhắn gần nhất của họ, bằng lời giản dị và hình ảnh nhỏ, kèm mọi mục chờ họ đủ để quyết ngay từ câu trả lời | [`/ketchup`](../ketchup/SKILL.md) |
| Nắm lại giống `/ketchup`, bằng một video slide phụ đề ngắn kèm các quyết định đang chờ dạng chữ bên dưới | [`/ketchup-video`](../ketchup-video/SKILL.md) |
| Biết một diff nhỏ có thể làm hỏng gì bên ngoài nó | [`/blast-radius`](../blast-radius/SKILL.md) |
| Chốt kiểu và hình dạng module trước khi viết mã vượt ranh giới hàm | [`/architect`](../architect/SKILL.md) |
| Chạy nhiều lượt thử trên cùng một brief rồi ghép thành bản tốt nhất | [`/arena`](../arena/SKILL.md) |
| Chạy kiểm tra song song theo lát cắt, hoặc cho worker chạy đua dưới dạng cloud agent | [`/swarm`](../swarm/SKILL.md) |
| Để các model khác nhau review diff và tìm cách phá vỡ nó | [`/interrogate`](../interrogate/SKILL.md) |
| Sửa lỗi kiểu test-first khi có đường test cục bộ rẻ | [`/tdd`](../tdd/SKILL.md) |
| Áp dụng quy tắc TypeScript cho công việc `.ts` hoặc `.tsx` | [`/typescript-best-practices`](../typescript-best-practices/SKILL.md) |
| Gỡ bỏ comment thừa trước khi review, dùng một người review không phải tác giả | [`/no-comments`](../no-comments/SKILL.md) |
| Lọc dấu hiệu AI khỏi văn xuôi | [`/unslop`](../unslop/SKILL.md) |
| Viết tài liệu, RFC, README, mô tả PR hoặc thông điệp commit theo chuẩn | [`/technical-writing`](../technical-writing/SKILL.md) |
| Nghe lại câu trả lời gần nhất bằng lời giản dị | [`/bro`](../bro/SKILL.md) |
| Trao cho agent cách kịch bản hóa để điều khiển ứng dụng và chứng minh hành vi | [`/create-verification-skill`](../create-verification-skill/SKILL.md) |
| Đưa skill kiểm chứng và bản đồ tính năng về đồng bộ với ứng dụng | [`/maintain-verification-skill`](../maintain-verification-skill/SKILL.md) |
| Kiểm chứng hình thức một tranh chấp đồng thời, bất biến, hoặc tính chất khác mà test hiếm khi chạm tới | [`/create-formal-verification-skill`](../create-formal-verification-skill/SKILL.md) |
| Đưa kiểm chứng hình thức về đồng bộ sau khi mã nó bao phủ thay đổi, và biết lỗi trượt là độ lệch hay bug | [`/maintain-formal-verification-skill`](../maintain-formal-verification-skill/SKILL.md) |
| Vẽ mô hình TLA+ hoặc chứng minh Lean 4 thành sơ đồ Mermaid kèm đường ngắn nhất tới từng vi phạm hay khoảng trống | [`/statechart`](../statechart/SKILL.md) |
| Kiểm duyệt một con số hiệu năng trước khi báo cáo hoặc hành động dựa trên nó | [`/benchmark-checklist`](../benchmark-checklist/SKILL.md) |
| Chạy một thay đổi lớn hoặc cắt ngang nhiều phần, hoặc công việc xem lại sau khi rời đi | [`/figure-it-out`](../figure-it-out/SKILL.md) |
| Giữ nhật ký quyết định trong lúc chạy và review lại sau đó | [`/show-me-your-work`](../show-me-your-work/SKILL.md) |
| Chọn model cho từng vai trò và ngân sách suy luận | [`/setup-pstack`](../setup-pstack/SKILL.md) |
| Biến thói quen làm việc của chính họ thành một skill chế độ cá nhân | [`/automate-me`](../automate-me/SKILL.md) |
| Biến bài học từ một tác vụ đã xong thành các chỉnh sửa skill | [`/reflect`](../reflect/SKILL.md) |
| Ngăn agent lặp lại cùng những sai lầm trong repo này | [`/correct`](../correct/SKILL.md) |
| Kiểm toán văn xuôi cho agent, thay quy tắc cưỡng chế được bằng mã và kiểm tra, cắt phần còn lại qua thí nghiệm cắt bỏ mù | [`/no-prose`](../no-prose/SKILL.md) |
| Xây trang có nút bấm đánh thức Grok Bot qua webhook | [`/make-bot-ui`](../make-bot-ui/SKILL.md) |
| Tìm đường trong bộ pstack | `/poteto-help` |

Nếu một thư mục skill nằm cạnh thư mục này thiếu khỏi bảng, đọc frontmatter của nó và định tuyến theo description của nó. Các thư mục `principle-*` được đề cập trong mục nguyên tắc bên dưới.

Các cặp dễ nhầm:

- `/how` giải thích mã làm gì. `/why` giải thích lý do. `/teach` chạy một hoặc cả hai và giải thích kết quả thật giản dị.
- `/arena` giao cho mọi worker cùng một brief và ghép những phần tốt nhất. `/swarm` chia công việc thành các lát cắt hoặc một cuộc đua và trả về một báo cáo.
- `/interrogate` review diff. `/blast-radius` tìm hỏng hóc bên ngoài diff và chứng minh một sự thật duy nhất làm cho thay đổi an toàn.
- `/recall` tái dựng ngữ cảnh xuyên qua các cuộc chat gần đây. `/ketchup` chỉ bao phủ cuộc chat này kể từ tin nhắn gần nhất của người dùng. Nối tiếp đúng một cuộc chat hoặc nhánh cụ thể là playbook Session pickup.
- `/figure-it-out` thiết kế một lượt chạy chặt chẽ. Playbook Autonomous run thúc một tác vụ tới điều kiện hoàn thành.
- `/correct` bắt đầu từ các lỗi lặp lại của agent và mã hóa bản sửa. `/no-prose` kiểm toán từ trên xuống các tài liệu, quy tắc và skill hiện có rồi xóa văn xuôi trượt thí nghiệm cắt bỏ mù.

Không nằm trong pstack:

- `/deslop`, `control-cli`, và `control-ui` đi kèm trong plugin `cursor-team-kit`.
- `/loop` và `/create-skill` là lệnh tích hợp sẵn của Cursor.
- pstack không có skill `/orchestrate`. Nếu menu slash hiện `/orchestrate`, một plugin khác đang cung cấp nó.

## Playbooks and principles

Playbook là các danh sách bước bên trong `/poteto-mode`, không phải skill, nên chúng không có lệnh slash. Bên trong `/poteto-mode`, việc mô tả tác vụ sẽ chọn một playbook, và các cụm từ sau gọi thẳng một playbook:

- "babysit this pr" hoặc "check on pr 123" chạy Babysit. Nó đưa PR tới trạng thái sẵn sàng merge và dừng tại đó. Nó không merge trừ khi người dùng yêu cầu merge, land, hoặc ship.
- "land the stack" chạy Shipping.
- "take over this branch" chạy Session pickup.
- "pause safely" chạy Pause safely.
- "full autopilot on this queue" chạy Autopilot-full. "autopilot, don't merge" chạy Autopilot-stack.
- "run the eval playbook" chạy Eval.

Thiếu `/poteto-mode`, một cụm từ như "babysit this pr" có thể khởi động skill riêng của Cursor cho cùng việc đó. Mục Playbooks của [`poteto-mode`](../poteto-mode/SKILL.md) liệt kê mọi playbook. [Trang hướng dẫn 6](../../docs/guide/06-verify-and-ship.md) trình bày việc mở, babysit và land PR.

pstack không có skill lập kế hoạch riêng. Plan Mode của Cursor hoạt động song song với nó. Với công việc trải qua nhiều pha hoặc PR xếp chồng, yêu cầu `/poteto-mode` lập kế hoạch sẽ chạy [playbook Multi-phase plan](../poteto-mode/playbooks/multi-phase-plan.md), viết ra kế hoạch và không cài đặt nó. Với câu hỏi thiết kế, playbook Prototype hoặc `/architect` giải quyết trong mã trước.

Các nguyên tắc (Principles) là các skill một quy tắc mà `/poteto-mode` đọc và trích dẫn trong câu trả lời. Người dùng hiếm khi gọi trực tiếp một cái. Họ điều hướng bằng tên thay thế, như "apply prove it works. show me the real output." Gõ `/principle-<name>` vẫn nạp được một nguyên tắc theo nhu cầu. [Trang hướng dẫn 8](../../docs/guide/08-principles.md) liệt kê chúng.

## Fix a run that went wrong

| Triệu chứng | Cách sửa |
|---|---|
| Chế độ ngừng áp dụng sau vài lượt | Nó được khởi động bằng Enter. Hãy khởi động dưới dạng Custom Mode, hoặc mở đầu mỗi tác vụ bằng `/poteto-mode`. |
| Một câu hỏi bị coi là bước tiếp theo của tác vụ trước | Nói "new task", hoặc nói lượt này không cần chế độ đó. |
| Lựa chọn model mới không có tác dụng | Quy tắc từ `/setup-pstack` áp dụng cho các cuộc chat mới. Hãy mở một cuộc chat mới. |
| Lượt chạy tốn nhiều hơn dự kiến | Xem đoạn về chi phí trong mục Get set up. |
| Một skill không tự nạp | Chỉ riêng `/setup-pstack` tự nạp từ lời người dùng. Các skill khác nạp khi người dùng gõ chúng hoặc khi `/poteto-mode` chạy chúng, và nó không chạy mọi skill. |
| Các agent song song ghi đè lên nhau | Cấp cho mỗi agent một worktree riêng, hoặc chạy chúng dạng cloud agent nơi mỗi con có máy riêng. |
| Một lượt chạy qua đêm có di chuyển nhưng không xong gì | `/loop` cần một kiểm tra có thể pass hoặc fail, không phải một khoảng thời gian. Xem [trang hướng dẫn 7](../../docs/guide/07-overnight.md). |
| Câu trả lời tuyên bố thành công từ một bản build xanh | Đòi đầu ra lệnh thật, luồng thật, giá trị lưu trữ, hoặc profile. Đó là nguyên tắc prove-it-works. |

Với một lượt chạy bị trôi hướng, [`references/prompting.md`](references/prompting.md) có các câu điều hướng một dòng. [Trang hướng dẫn 10](../../docs/guide/10-recipes-and-pitfalls.md) có thêm các cạm bẫy và các công thức đáng sao chép.

## Make pstack my own

- [`/automate-me`](../automate-me/SKILL.md) phác thảo một skill chế độ cá nhân từ chính lịch sử của người dùng, để dùng cùng với `/poteto-mode`.
- [`/reflect`](../reflect/SKILL.md) sau một phiên biến các bài học của nó thành các chỉnh sửa skill do người dùng duyệt.
- `/poteto-mode write a skill for <workflow>` chạy playbook soạn thảo skill. Playbook eval kiểm thử một thay đổi skill một cách mù.
- Sửa một skill cư xử sai trong PR riêng của nó, không sửa lồng trong công việc tính năng nơi nó gặp sự cố.

[Trang hướng dẫn 9](../../docs/guide/09-make-it-yours.md) trình bày từng mục này.

## Reply

Mở đầu bằng câu trả lời. Đưa tối đa một prompt ví dụ trong một khối mã, chỉnh sửa từ [`references/recipes.md`](references/recipes.md) khi có mẫu khớp, rồi liên kết tới file đó. Giữ ngắn trừ khi người dùng yêu cầu toàn bộ bản đồ.
