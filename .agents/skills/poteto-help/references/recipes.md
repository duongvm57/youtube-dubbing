# Các prompt đáng sao chép

Thay bằng đường dẫn, skill và bước kiểm tra hoàn thành thật. Diễn đạt thoải mái đều dùng được.

## Hiểu vấn đề

- `/poteto-mode read <thread>. restate the underlying issue in your own words, in plain english.`
- `/in-your-own-words <long or messy ask>`
- `/sharpen <the prompt you're about to send>`
- `/reframe <what you're building, in your own words>`
- `/poteto-mode investigate why <symptom>. give me what we know, what data you used, and your best hypotheses. don't change any code yet.`
- `use /how to understand <subsystem>. then use /why to find out why it broke recently.`
- `/recall my work on <topic> from last week, then read <issue>.`
- `/teach me why you implemented it this way and not <other way>. what did you trade off?`
- `/poteto-mode take over this branch. read the decision log, find what's done, and continue. don't redo finished work.`

## Xây dựng

- Lỗi: `/poteto-mode <symptom>. repro first, then fix and verify.`
- Lỗi trong ứng dụng: `/poteto-mode repro this with /verify-<app>. if it repros on main, fix it and show me a video as proof.`
- Lỗi có đường test rẻ: `/poteto-mode repro <bug> first. if there's a cheap test path, /tdd it. then fix and rerun.`
- Tính năng: `/poteto-mode add <behavior>. <current output> stays byte-identical. verify both.`
- Refactor: `/poteto-mode move <code> into one module, zero behavior change. record the current output first and prove it's unchanged after.`
- Hiệu năng: `/poteto-mode <operation> takes <time> on <fixture>. trace it, fix the measured cause, show me before and after.`

## Thiết kế và lập kế hoạch

- `/poteto-mode prototype a few options for <feature>. take screenshots or videos for me to compare.`
- `/poteto-mode we need <feature>. /architect it first, and answer open questions with prototypes. let me review before proceeding.`
- `/poteto-mode write a tutorial for how i would use <new package> first. then /teach me why it beats the current one.`
- `ask /arena for a second opinion on this thread and our approach.`
- `/poteto-mode turn this design into a plan. small verifiable PRs, each with its own verification steps.`
- `/poteto-mode plan the migration of <library> to <target>. small verifiable PRs. the result must match the original exactly, bugs included.`

## Review và ship

- `/interrogate the whole branch, but skeptically. don't change anything yet. no nitpicks unless it's a real bug or regression.` Đọc cả danh sách Dropped.
- `/no-prose <dir or repo>` kiểm toán markdown dành cho agent, mã hóa các quy tắc cưỡng chế được vào mã và lint, rồi cắt phần còn lại bằng thí nghiệm cắt bỏ mù.
- `/create-formal-verification-skill prove <property> holds in <module>, even when <steps> interleave or retry.` Sau các lượt merge hoặc refactor trong đoạn mã đó: `/maintain-formal-verification-skill`.
- `/swarm check every package under <dir> against its check script. one worker per package. one report.`
- `/poteto-mode open the pr. small ordered commits, evidence in the description.`
- `/poteto-mode babysit this pr. get it green.` Chỉ xem trạng thái: `/poteto-mode check on pr <number>. anything outstanding?`
- `/poteto-mode land the stack.`

## Rời máy và quay lại

- `/poteto-mode im going to bed. <goal> in a fresh worktree off <base>. done means <checks>. keep a decision log. don't ask me before committing. /loop until done. if you're truly stuck after a few hours, stop and write up why.`
- `/show-me-your-work catch me up on what you did last night.` Đọc mục Attention của nó trước.
- `/ketchup` cập nhật cho bạn về cuộc chat này từ tin nhắn gần nhất của bạn và liệt kê mọi quyết định đang chờ bạn.
- `/poteto-mode full autopilot on this queue. each item is independent.`
- `/poteto-mode autopilot these changes, but don't merge. i'll land them.`
- `/reflect capture what we learned so the next run doesn't repeat it.` Chỉ duyệt các chỉnh sửa làm thay đổi một quyết định tương lai.
- `/bro` phát biểu lại câu trả lời gần nhất bằng lời giản dị.
