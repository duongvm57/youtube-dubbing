---
name: show-me-your-work
description: "Giữ một chuỗi quyết định có thể review cho công việc chạy dài hoặc không giám sát: một file log TSV với một dòng cho mỗi quyết định (cái gì, tại sao, bằng chứng, kết quả). Mặc định lưu cục bộ; commit nó khi người review cần chuỗi ghi chép để tin kết quả. Dùng cho /show-me-your-work, các lượt chạy tự trị hoặc nhiều pha, hoặc công việc con người xem lại sau khi rời đi."
disable-model-invocation: true
---

# Show me your work

Giữ một file log chuẩn duy nhất.

## The format

Một file TSV duy nhất, mỗi quyết định một dòng. Mỗi ô giữ trên một dòng. Bằng chứng là một con trỏ, không phải văn xuôi.

Chép `references/decision-log-template.tsv` (dòng tiêu đề) để bắt đầu một log sạch. Các cột:

- **ts.** Dấu thời gian ISO8601.
- **phase.** Pha hoặc luồng công việc.
- **decision.** Điều đã chọn hoặc đã làm, một dòng.
- **why.** Lý do bằng lời giản dị. Nếu một nguyên tắc dẫn dắt nó, nói bằng lời thường, không dùng nhãn thuật ngữ.
- **evidence.** Một liên kết hoặc đường dẫn chứng minh nó: commit SHA, số PR, `file:line`, hoặc đường dẫn tạo tác, trace, hay ảnh chụp màn hình. Không bao giờ viết thành đoạn văn.
- **result.** Kết quả hoặc trạng thái vị từ: `tests green`, `reverted`, `pixel-diff 0`, `INCONCLUSIVE`, `open`.

Một ví dụ, viết bằng lời giản dị để người review liếc qua là đọc được.

```
ts	phase	decision	why	evidence	result
2026-05-24T09:02:00Z	frame	counted the work first, about 100 components and roughly 75 hours	wanted to know the size before starting a long run	commit 3a9f1c2	found 5 things to sort out before starting
2026-05-24T09:40:00Z	harness	took screenshots of the old version before changing anything	so we can compare old against new and catch any visual change	scripts/snapshot.sh, baseline/	saved 120 reference screenshots
2026-05-24T11:15:00Z	widget	moved the widget styles over without changing how it looks	keep the change small and the result identical	commit 7c21e0a, pixel-diff 0	looks identical, tests pass
2026-05-24T12:30:00Z	widget	threw out a helper's work because its screenshots were blank	checked the real files instead of trusting its summary	worktree reset	reverted, tightened the instructions for next time
```

## Logging a row

Viết từng mục theo cách bạn kể cho đồng đội nghe mình đã làm gì. Lời giản dị, hành động cụ thể, không giọng AI hay thuật ngữ trừu tượng (skill **unslop** áp dụng cho cả nội dung log).

Dùng script trợ giúp `scripts/log.sh <logfile> <phase> <decision> <why> <evidence> <result>`. Nó đóng dấu `ts`, ghi dòng tiêu đề ở lần dùng đầu, xóa tab/xuống dòng thừa, và thêm dấu nháy đơn trước mọi ô bắt đầu bằng `=`, `+`, `-`, hoặc `@`. Một lệnh `printf` trần nối thêm dòng cũng chạy được, nhưng phải lưu ý đúng các byte đó nếu ô lấy từ văn bản sinh ra hoặc do người dùng nhập.

Ghi log các điểm quyết định và mốc kiểm tra, không ghi mọi thao tác: một ngã rẽ đã chọn, một đơn vị hoàn tất kèm kết quả xác minh, một cú xoay trục hoặc revert kèm tín hiệu kích hoạt, một điểm chặn được đưa ra, một cổng kiểm tra được sửa. Với các lượt chạy vòng lặp, mỗi vòng một dòng. Bỏ qua những việc tầm thường và hiển nhiên.

Một lượt chạy (run) là một cuộc hội thoại agent, bao gồm các lượt sau đó và mọi bản tóm tắt của nó. Một lần tiếp nhận phiên, một agent thay thế, hoặc một cuộc chat mới bắt đầu một lượt chạy mới. Khi một lượt chạy ghi tiếp vào log đã có dòng sẵn, dòng đầu tiên của nó có phase `start`, và tương tự với dòng đầu tiên của nó sau dòng `start` của một lượt chạy khác. Vì vậy một lượt chạy quay lại log ở lượt sau trước tiên đọc các dòng cuối của log để xem liệu lượt chạy khác có ghi kể từ lúc đó không. Một dòng `start` nêu khoảng `ts` của các dòng trước nó mà lượt chạy này không viết, và cột evidence của nó nêu tên lượt chạy này, như agent id của nó. Không dùng phase `start` cho bất kỳ mục đích nào khác.

## Where it lives

Mặc định file log là tạo tác làm việc, không commit. Giữ nó tại `decisions.tsv` trong thư mục làm việc, hoặc `.audit/<task-slug>.tsv` khi nhiều nỗ lực chạy cùng lúc, và để ngoài git.

Chỉ commit nó khi công việc đủ lớn để người review cần chuỗi ghi chép mới tin được kết quả.

## Rules

- Chỉ nối thêm (append-only). Một quyết định sai nhận một dòng mới thay thế nó. Không bao giờ sửa hoặc xóa lịch sử.
- Ưu tiên bằng chứng sinh ra bởi các script đã commit hơn là lệnh chạy tay một lần (skill nguyên tắc **encode-lessons-in-structure**).

## Audit the log against the transcript

Ở cuối lượt chạy, trước khi bàn giao, kiểm tra xem log có nói thật không. Đọc transcript của lượt chạy này dưới thư mục `agent-transcripts/` của workspace đang hoạt động (system prompt nêu đường dẫn này). Đừng glob xuyên qua `~/.cursor/projects/*/`. Việc đó đọc các cuộc chat riêng tư không liên quan. Đối chiếu các dòng của lượt chạy này với những gì thực sự đã xảy ra. Mỗi đoạn dòng của nó bắt đầu tại một dòng `start` của lượt chạy này, hoặc tại dòng đầu tiên nếu lượt chạy này tạo ra log, và kết thúc tại dòng `start` tiếp theo của một lượt chạy khác:

- Kiểm tra rằng mỗi dòng ánh xạ tới một quyết định hoặc hành động thật.
- Kiểm tra rằng bằng chứng của mỗi dòng phân giải được và thể hiện đúng điều dòng đó khẳng định.
- Một ngã rẽ, cú xoay trục, hoặc hướng bị bỏ rơi đã định hình công việc nhưng chưa được ghi log là một lỗ hổng. Hãy bổ sung nó.

Sửa log, không sửa câu chuyện. Kiểm toán không bao giờ sửa hay xóa một dòng nào, kể cả một dòng bịa ra. Khi một dòng không ghi lại quyết định hay hành động thật nào, hoặc khẳng định hay bằng chứng của nó sai, hãy thêm một dòng thay thế nó với điều thực sự đã xảy ra và một con trỏ phân giải được. Kiểm toán này không kiểm tra các dòng nằm ngoài các đoạn của lượt chạy này. Nếu chính công việc của lượt chạy này cho thấy một dòng ngoài đoạn đó sai, thay thế nó như mọi quyết định sai khác.

## Cross-model review of the trail

Trước khi bàn giao, spawn một subagent trên model của một vendor khác với model đã làm công việc. Tự review không thể thay thế. Subagent đọc chuỗi kiểm toán và transcript của lượt chạy, rồi gắn cờ những gì người dùng nên chú ý. Không phải làm lại công việc, mà là quét những gì chưa tối ưu hoặc rủi ro. Chọn mức suy luận của từng subagent theo công việc, đúng theo mục Subagents của skill **poteto-mode**.

- Các quyết định được ghi log với bằng chứng yếu hoặc thiếu.
- Các bước xác minh bị bỏ qua hoặc tuyên bố đạt mà không có bằng chứng trong transcript.
- Các lựa chọn trông rủi ro khi nhìn lại (vội vàng, phình phạm vi, che đậy triệu chứng).
- Các lỗ hổng mà người dùng sẽ bỏ sót nếu chỉ lướt nhanh.

Mọi câu trả lời cho lượt chạy tạo ra chuỗi ghi chép đều kết thúc bằng một mục "Attention". Mở đầu bằng tên model của người review trên một dòng riêng (`reviewed by <model>`), rồi liệt kê từng cờ trỏ tới các dòng hoặc thời điểm cụ thể. "No flags" là một giá trị hợp lệ. Riêng tên model thì không.

## Reviewing the trail

Đọc từ trên xuống dưới, lần theo các con trỏ bằng chứng, kiểm tra ngẫu nhiên. GitHub hiển thị file TSV đã commit dưới dạng bảng. Lệnh `column -s$'\t' -t decisions.tsv` hiển thị nó trong terminal.

## Composing this skill

Các skill khác định tuyến chuỗi kiểm toán của chúng tới đây thay vì tự chế một định dạng mới. Tham chiếu nó theo tên và để nó làm chủ định dạng. Đừng lặp lại danh sách các cột.
