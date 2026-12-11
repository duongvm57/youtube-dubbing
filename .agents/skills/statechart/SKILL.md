---
name: statechart
description: "Kiểm tra một mô hình TLA+ bằng TLC hoặc một chứng minh Lean 4 và vẽ nó dưới dạng Mermaid. Báo cáo các đường lỗi ngắn nhất cho TLA+, cùng đồ thị bổ đề bằng ngôn ngữ thường, cây chứng minh, khoảng trống, bước trượt, mã native, và tiên đề tùy chỉnh cho Lean 4. Dùng cho /statechart."
disable-model-invocation: true
---

# Statechart

Vẽ cách một hệ thống TLA+ chuyển giữa các trạng thái hoặc cách một chứng minh Lean 4 hoạt động, bằng lời của người vận hành.

## Run

`scripts/statechart` chạy `scripts/statechart.ts` với Node 22.18 đến 22.x, Node 23.6 trở lên, Bun 1.1.5 trở lên, hoặc Deno 2.0 trở lên. Trên Windows gốc, chạy `node --disable-warning=ExperimentalWarning <skill dir>/scripts/statechart.ts` với Node 22.18 đến 22.x, hoặc Node 23.6 trở lên. Tham số vị trí đầu tiên chọn chế độ TLA+ hoặc chế độ Lean 4 tương ứng. `--out DIR` phải mới hoặc rỗng ở cả hai chế độ.

### TLA+ models

Làm việc trong một thư mục nháp bên ngoài repo, viết đặc tả TLA+ và file cấu hình của nó, rồi chạy:

```sh
<skill dir>/scripts/statechart SPEC.tla [--config FILE] [--view FILE] [--out DIR]
```

Lần chạy TLA+ đầu tiên cài TLC và Java bằng mise và cần truy cập mạng. `--tactics` chỉ áp dụng cho file `.lean` và thoát mã 2 trên đầu vào `.tla`.

### Lean 4 proofs

Chạy trên một file `.lean` ghim ở Lean `v4.34.1`, hoặc một file `.lean` độc lập không có `lean-toolchain`:

```sh
<skill dir>/scripts/statechart FILE.lean THEOREM [--view FILE] [--tactics] [--out DIR]
```

- `THEOREM` nhận tên khai báo đầy đủ hoặc một hậu tố ngăn cách bằng dấu chấm duy nhất trong `FILE.lean`. Các khai báo không an toàn và định nghĩa không phải định lý thoát mã 2.
- Trỏ `--out` tới một thư mục nháp bên ngoài repo để sơ đồ nằm ngoài bản checkout của bạn. Không có `--out`, đầu ra đi tới `<short-theorem>-proof` bên cạnh `FILE.lean`.
- `--view FILE` áp dụng một module view ngôn ngữ thường cho `lemmas.mmd` và `proof.mmd`.
- `--tactics` hiển thị các dòng tactic Lean thô bên trong các hộp của `proof.mmd`.
- `--config` chỉ áp dụng cho đặc tả TLA+ và thoát mã 2 trên đầu vào `.lean`.
- Tra cứu toolchain kiểm tra `LEAN_SYSROOT`, rồi `lean` và `lake` trên `PATH` từ thư mục gốc gói, rồi bản cài `mise` `http:lean` đã ghim cho `v4.34.1`. Mọi binary phân giải được phải báo `v4.34.1`. Bất kỳ ghim hoặc phiên bản nào khác thoát mã 2.
- Các lượt chạy trên một gói Lake gọi `lake setup-file` tại chỗ. `lake setup-file` ghi thư mục `.lake/` bị gitignore và có thể tạo `lake-manifest.json` khi gói chưa có. Sao chép gói Lake vào một thư mục tạm trước để `.lake/` nằm ngoài bản checkout của bạn.

## TLA+ workflow

### Write the spec

- Viết mỗi quy tắc mà người vận hành đồng thuận dưới dạng một `INVARIANT`. Một quy tắc có thể kiểm tra màn hình, kết quả, giá trị lưu trữ, hoặc thông điệp. Thêm bất kỳ biến nào một quy tắc cần, và không bao giờ làm yếu một quy tắc để nó thỏa mãn.
- Viết `Next` dưới dạng tuyển của các hành động, như `YouPressPlay \/ YouPressStop`. Nếu không TLC sẽ đặt tên mọi bước là `Next`.
- Một trạng thái không có bước đi ra vi phạm `NoDeadlock`, ngay cả khi nó là trạng thái kết thúc hợp lệ. Nếu một `INVARIANT` hoặc `PROPERTY` đã dùng `NoDeadlock`, tên quy tắc là `CHECK_DEADLOCK`. Thêm một hành động trạng thái kết thúc không làm gì vào `Next`, như `Done == phase \in {"paid", "failed"} /\ UNCHANGED vars`, và đặt nhãn nó trong `step()`.

### Pick the TLA+ chart

Đặt nhãn trạng thái, nhãn mũi tên, các pha, màu sắc và tiêu đề của người vận hành vào một module `--view FILE`. Hàm xuất `state(vars)` của nó chọn hình dạng sơ đồ:

- Một chuỗi vẽ sơ đồ phẳng: `export const state = (v) => (v.paid ? "Paid" : "Paying");`
- Một mảng vẽ các trạng thái cha: `export const state = (v) => v.main.split(".");`
- Một đối tượng vẽ một vùng song song cho mỗi khóa: `export const state = (v) => ({ Playback: v.playback, Volume: v.volume });`

Đặt nhãn trạng thái theo những gì người vận hành thấy hoặc quan tâm, như "Paying" hoặc "Lease held, write pending", không kèm tên biến. Trong `vars`, một dãy TLA+ là một đối tượng đánh khóa từ 1, nên `v.pc[1]` là `pc[1]`. Một tập hợp là một mảng.

Xuất `step(action, from, to)` để đặt nhãn mũi tên từ tên hành động TLC cùng `vars` trước và sau. Viết những gì người vận hành thấy xảy ra, như "you press play" hoặc "the connect fails", không dùng mã hay tên hành động TLA+. Đặt cùng nhãn cho hai hành động khi chúng tạo ra cùng một chuyển trạng thái trên sơ đồ để chúng dùng chung một mũi tên.

Khi một bước đòi hỏi điều kiện, nối điều kiện đó trong ngoặc vuông bằng lời người vận hành, như `you press play [while the file loads]`. Trong sơ đồ nhiều vùng, bỏ ngoặc vuông cho các vùng khác. Lệnh tự động thêm điều kiện vùng khác, như `[when Offline]`, và ngoặc vuông tùy chỉnh sẽ ghi đè chúng. Khi một giá trị không đặt nhãn quyết định trạng thái đích, nêu tên kết quả trong nhãn, như "the roster read fails".

View cũng có thể xuất ba thuộc tính tùy chọn:

- `group(vars)` trả về tên pha. Một trạng thái sơ đồ không có màu khi các trạng thái mô hình của nó thuộc các nhóm khác nhau.
- `colors` ánh xạ mỗi tên nhóm sang `blue`, `orange`, `purple`, `yellow`, `teal`, `tan`, hoặc `pink`.
- `title` đặt tiêu đề sơ đồ.

Làm cho `state()`, `group()`, và `step()` chỉ phụ thuộc vào tham số của chúng. Lệnh gọi `state()` và `group()` tối đa một lần cho mỗi trạng thái mô hình, gọi `step()` tối đa một lần cho mỗi bước, và tái sử dụng các kết quả đó cho cả sơ đồ lẫn `report.md`.

Sơ đồ lược bỏ các bước đứng yên trong cùng một nhãn trạng thái. Tách một nhãn ra khi người vận hành cần nhìn thấy bước như vậy.

Hướng tới 20 mũi tên trở xuống. Trước hết làm thô các nhãn `state()`. Gộp các giá trị hành xử giống nhau, và bỏ chi tiết người vận hành không cần, như một lệnh gọi đang bay mà kết quả trả về không thay đổi gì. Giữ mọi trạng thái trên đường lỗi và mọi dấu đánh dấu. Không bao giờ biến trạng thái `breaks` thành `mayBreak` hoặc gộp các trạng thái vi phạm những quy tắc khác nhau. Nếu sơ đồ vẫn quá rối, trả về `null` từ `step()` cho các bước không cần thiết, như lệnh reset toàn cục hoặc mũi tên trùng lặp. Khi bạn ẩn bước, tuân thủ bốn quy tắc:

- Giữ mọi trạng thái sơ đồ đều đi tới được qua mũi tên từ một trạng thái bắt đầu.
- Giữ ít nhất một mũi tên đi ra khỏi mọi trạng thái sơ đồ có thể đi bước tiếp trong mô hình.
- Ẩn toàn bộ các bước đằng sau một mũi tên, hoặc không ẩn bước nào trong chúng, để bạn không thu hẹp điều kiện của nó.
- Liệt kê các bước bị ẩn trong phần bàn giao.

### Read the TLA+ report

- Một trạng thái nhận `breaks` khi mọi trạng thái mô hình đằng sau nó vi phạm một quy tắc, và `mayBreak` khi chỉ một số vi phạm. Chú giải liệt kê các quy tắc bị vi phạm theo từng dấu và gộp nhiều quy tắc lên cùng một dấu, nên hãy nêu rõ trong phần bàn giao trạng thái nào vi phạm quy tắc nào. Trong sơ đồ nhiều vùng, một trạng thái nhận dấu khi mọi tổ hợp trạng thái vùng chứa nó đều có thể vi phạm một quy tắc. Khi một tổ hợp có thể vi phạm quy tắc mà không trạng thái nào của nó có dấu, mọi trạng thái trong tổ hợp đó đều nhận dấu.
- TLC tiếp tục khám phá vượt qua các trạng thái đã lỗi, nên sơ đồ gồm cả các trạng thái sau lỗi và một mô hình không giới hạn có thể chạy mãi mãi. Giữ các hằng số nhỏ hoặc thêm một `CONSTRAINT`.
- Với `VIEW` hoặc `SYMMETRY`, TLC gộp các trạng thái tương đương về một đại diện. Một mũi tên có thể trỏ tới đại diện đó thay vì trạng thái mà bước vừa chạm tới, và `report.md` ghi chú khi điều đó xảy ra.
- TLC kiểm tra quy tắc trên các trạng thái vượt qua `CONSTRAINT` hoặc `ACTION_CONSTRAINT`, nhưng không khám phá tiếp chúng hay kiểm tra deadlock cho chúng. Sơ đồ chỉ vẽ trạng thái vượt biên khi một đường lỗi ngắn nhất kết thúc tại đó, và `report.md` đưa ra đường đi đó. TLC cũng kiểm tra quy tắc sau các bước bị loại bởi `ACTION_CONSTRAINT`, ngay cả khi một đường khác tới được trạng thái kế tiếp. Sơ đồ chỉ vẽ bước bị loại khi một đường lỗi ngắn nhất kết thúc bằng nó.
- Lệnh chạy TLC với một worker trên cấu hình đúng như đã viết. Khi một quy tắc bị vi phạm, nó bỏ quy tắc đó và chạy lại TLC cho tới khi không còn quy tắc nào vi phạm. Các lượt chạy lại sau lần vi phạm đầu dừng ở 100,000 trạng thái phân biệt. Nếu một lượt chạy lại chạm trần đó hoặc dừng do lỗi, `report.md` liệt kê các quy tắc bị bỏ qua dưới mục "Rules not checked" và sơ đồ để chúng không đánh dấu. Các quy tắc đó có thể thỏa hoặc vi phạm. Xóa các quy tắc đã vi phạm khỏi cấu hình hoặc thu nhỏ mô hình để kiểm tra chúng. Vì module đặt trần làm đổi thứ tự biến của TLC, lượt chạy lại một `PROPERTY` có thể trả về phản ví dụ khác.
- `tlc.out` lưu đầu ra của TLC trên cấu hình đúng như đã viết. Khi sơ đồ lược bỏ đường lỗi của một quy tắc bị vi phạm, `tlc-RULE.out` lưu đầu ra của lượt chạy đã tìm ra nó. Khi Java chạy với `-XX:+UseParallelGC` và TLC lặp lại cảnh báo đầu tiên của nó, `tlc.out` chỉ ghi cảnh báo đó một lần vì TLC lược bỏ bản trùng khỏi đầu ra `-tool`.

## Lean 4 workflow

Một lượt chạy phân tích `FILE.lean` một lần và ghi tối đa bốn file vào `--out`:

- `lemmas.mmd` vẽ sơ đồ phụ thuộc định lý `flowchart TD`, giới hạn tối đa 60 nút. Mỗi bổ đề mở đầu bằng tóm tắt docstring của nó, cắt theo ranh giới từ hoặc mệnh đề, nằm trên tên ngắn của nó, và chú giải ghi `Arrows mean uses`. Cạnh liền chỉ đi qua các hàm phụ của trình biên dịch. Cạnh chấm `via def` đi qua các định nghĩa của người dùng, opaque, hoặc inductive. Cạnh dày lần theo các đường chưa chứng minh ngắn nhất.
- `proof.mmd` vẽ cây chứng minh `flowchart TD` khi định lý có các bước tactic, giới hạn tối đa 40 khối. Các hộp bỏ phần khai báo kiểu và binder mở đầu và tước bỏ các tiền tố cha lặp lại như `mp.` khỏi các nhánh tách lồng nhau. Chúng dịch các thẻ trường hợp chuẩn của Lean gồm `mp`, `mpr`, `inl`, `inr`, `zero`, `succ`, `nil`, `cons`, `true`, và `false` sang ngôn ngữ thường. Không có `--tactics`, các hộp bỏ kịch bản tactic thô và hiển thị khẳng định, giả thiết cục bộ mới, bổ đề được gọi, và kết quả: `Proven`, `Unproven gap (sorry)`, `Failing step`, `Open goal`, hoặc `Depends on unproven gap`.
- `report.md` liệt kê phán quyết kiểm toán, các đường chưa chứng minh ngắn nhất, danh sách tiên đề đầy đủ, các giả thiết, mục tiêu và kịch bản tactic không cắt xén theo từng khối, phát biểu các bổ đề, và chẩn đoán của Lean giới hạn trong định lý đích.
- `facts.json` lưu JSON `format: 1` từ `scripts/lean/Extract.lean`.

### Write a Lean 4 view

Đặt tiêu đề, tóm tắt khẳng định, tên nhóm và mô tả nhánh bằng ngôn ngữ thường vào một module `--view FILE`:

- `title` là một chuỗi hoặc `{ lemmas?: string, proof?: string }`.
- `lemma(info)` trả về một chuỗi ngôn ngữ thường, `{ label, group?, hide? }`, `null` để ẩn một bổ đề hỗ trợ sạch, hoặc `undefined`.
- `group(info)` trả về tiêu đề subgraph bằng ngôn ngữ thường thay cho tên module thô, `null`, hoặc `undefined`.
- `branch(info)` trả về chuỗi ngôn ngữ thường hoặc `{ label, detail? }` cho một nút cây chứng minh. `info` mang các giá trị `id` ổn định như `"root"` và `"root.0"`, cộng `goal`, `newHyps`, `tactics`, `lemmas`, `status`, `caseTag`, `rawCaseTag`, `depth`, `isRoot`, `isLeaf`, và `times`. Khi `times > 1` gộp các nhánh có mục tiêu khác nhau, `info.goal` là `""` và `info.newHyps` rỗng.
- `caseLabel(tag, info)` trả về nhãn cạnh bằng ngôn ngữ thường cho một nhánh tách, hoặc `undefined`.

Trình biên dịch cưỡng chế ba quy tắc đúng đắn:

- Một view không bao giờ được ẩn định lý đích, bất kỳ nút nào có `sorry` hoặc bước trượt, bất kỳ tiên đề tùy chỉnh nào, bất kỳ nút tính toán native nào, hoặc bất kỳ bổ đề nào phụ thuộc vào khoảng trống chưa chứng minh hay tiên đề. Nếu một view cố ẩn một mục như vậy, lệnh thoát mã 2.
- Một view không bao giờ được thay đổi lớp tin cậy hay đổi một nhánh chưa chứng minh thành xanh. Lớp trạng thái, hình màu đỏ hoặc hổ phách, cạnh dày, và huy hiệu tin cậy luôn đến từ dữ kiện Lean.
- Khi một view ẩn một bổ đề hỗ trợ sạch, trình biên dịch nối cầu các cạnh phụ thuộc bắc cầu đi qua nó, bảo toàn mọi tiên đề để `checkAxioms` vẫn khớp với `Lean.collectAxioms`, và ghi nhận số lượng mục bị ẩn trong chú giải sơ đồ và `report.md`.

### Exit codes and trust boundary

- Mã thoát `0` nghĩa là một chứng minh đóng chỉ dùng tối đa `propext`, `Classical.choice`, và `Quot.sound`.
- Mã thoát `1` nghĩa là một phát hiện kiểm toán: `sorry`, một bước trượt trong định lý đích, một mục tiêu còn mở, mã native chưa kiểm tra như `native_decide` hoặc `Lean.ofReduceBool`, hoặc một tiên đề tùy chỉnh.
- Mã thoát `2` nghĩa là tham số không hợp lệ, export `--view` hỏng hoặc vi phạm tính đúng đắn, bản ghim Lean không được hỗ trợ, file có header `module`, định lý thiếu hoặc mơ hồ, hoặc lỗi bất biến `checkAxioms` hay `checkTree`.
- Mã thoát `130` hoặc `143` nghĩa là `SIGINT` hoặc `SIGTERM` đã dừng lượt chạy, giết nhóm tiến trình worker, và không ghi gì.

Việc trích xuất tactic phân tích mã của gói, vì vậy sơ đồ Lean giải thích chứng minh và không thay thế cho một lượt build độc lập hay cổng xác minh tiên đề.

## Show the chart

Hiển thị `chart.mmd` cho TLA+, hoặc `lemmas.mmd` trước kèm `proof.mmd` như phần đào sâu tùy chọn cho Lean 4, dưới dạng các khối mã `mermaid`.

Với TLA+, ngân sách sơ đồ là 500 trạng thái do TLC đếm trên cấu hình đúng như đã viết. Vượt quá 500 trạng thái, lệnh chỉ vẽ các đường lỗi và không ghi `chart.mmd` khi không có quy tắc nào bị vi phạm. Nó vẫn kiểm tra từng quy tắc, và `report.md` đưa số trạng thái cùng từng đường lỗi. Thu nhỏ mô hình để vẽ toàn bộ đồ thị.

Kết xuất sơ đồ bằng Pele theo `references/render.md` khi người vận hành yêu cầu hình ảnh hoặc sơ đồ quá lớn để đọc dạng văn bản. Không dùng trình kết xuất khác trừ khi người vận hành yêu cầu.

## Hand off

Giao cho người vận hành từng sơ đồ, văn bản Mermaid của nó, và câu lệnh để sinh lại các file vào một thư mục `--out` mới.

- Với TLA+, thêm một dòng cho mỗi lỗi kèm quy tắc, câu mô tả quy tắc đó của người vận hành, và đường đi đánh số từ `report.md`. Nêu rõ mô hình bỏ sót điều gì và bất kỳ bước nào bị ẩn bởi `--view`.
- Với Lean 4, mở đầu bằng sơ đồ bổ đề ngôn ngữ thường `lemmas.mmd` và kèm `proof.mmd` như phần đào sâu tùy chọn. Liệt kê từng đường chưa chứng minh và phán quyết mã thoát từ `report.md`, đồng thời ghi chú mọi bổ đề hỗ trợ bị ẩn bởi `--view`.

Khi một mô hình TLA+ mô tả mã nguồn, phát lại từng đường lỗi trên mã thật dưới dạng bài test hoặc bản tái hiện sống, mỗi hành động một bước. Nếu lỗi không xảy ra, coi mô hình là sai cho tới khi bạn chứng minh được điều ngược lại.
