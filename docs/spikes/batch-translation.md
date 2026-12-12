# Spike dịch theo batch

Trạng thái: bộ chạy thử offline và gate strict đang trong diff chờ review; phạm vi hiện tại chỉ là mock localhost. Chưa có phép đo trên provider thật.

## Kết luận

- Bộ chạy thử trong `spikes/batch-translation/` chạy được cả hai dạng API: `gtx` qua endpoint giống `translate_a/single` và API kiểu OpenAI qua `/v1/chat/completions` với JSON schema có `id`.
- Fixture tổng hợp có 300 segment trong 1199,55 giây, tương đương 19,99 phút. Ma trận batch gồm 1, 10, 50 và 100 segment.
- Với response sạch từ mock, mọi tổ hợp provider và cỡ batch có 0 segment thiếu, trùng, sai thứ tự, sai kiểu và không rõ nguồn.
- Output trống, thiếu `text`, sai kiểu `text`, thiếu một phần marker hoặc mất toàn bộ marker đều không còn được báo là hợp lệ. Khi marker không đủ để xác định thứ tự, `wrongOrder` và `unknown` giữ giá trị `null` trong tổng hợp thay vì bị đổi thành 0.
- Hai bản dịch có cùng nội dung nhưng mang hai `id` khác nhau không bị tính là trùng id. Chỉ một `id` xuất hiện lần thứ hai mới tính là trùng id.
- HTTP lỗi hoặc 429 sau khi hết retry làm integrity chuyển sang `incomplete` và `valid: false`. Completion gate từ chối artifact như vậy; negative smoke chỉ pass khi ghi đúng evidence lỗi giả.
- Khi mock trả 429 sau 3 request thành công, cả hai provider đọc `Retry-After: 1`, chờ thật khoảng 1 giây, thử lại một lần và hoàn thành đủ 30 batch. Đây là kiểm tra cơ chế backoff, không phải tần suất 429 thật.
- Các số p50 và p95 dưới đây chỉ đo vòng lặp HTTP local, payload, parser và độ trễ giả 1 ms của mock. Chúng không phải baseline của Google, OpenAI hay một provider OpenAI-compatible thật.

## Phạm vi đo

Lượt chạy dùng Node.js v24.24.0 trên Linux arm64, 4 CPU. Tải máy lúc ghi kết quả trong `results.json` có load average 0,69, 0,60 và 0,52. Mỗi cặp provider và cỡ batch chạy 5 lần lặp. Một lần lặp dịch đủ 300 segment.

Mock HTTP chạy trên `127.0.0.1` và không gửi dữ liệu ra ngoài. Không có API key thật, billing, transcript thật hay request tới provider thật. Header `authorization` trong client OpenAI chỉ mang chuỗi giả `spike-mock-key` để kiểm tra shape request.

## Cách chạy lại

```sh
node --test spikes/batch-translation/harness.test.mjs
node spikes/batch-translation/harness.mjs spikes/batch-translation/results.json
```

Kết quả thô nằm ở `spikes/batch-translation/results.json`.

## Cổng đánh giá offline

`evaluateSpikeResults(results)` mặc định là gate hoàn thành offline. Gate này chỉ chấp nhận một ma trận đầy đủ và tự nhất quán với ít nhất 5 lần lặp. Ngưỡng này là tối thiểu, không phải giá trị chính xác. Khi artifact có `benchmarkConfig.evaluationMode`, giá trị này phải khớp mode đang đánh giá. Artifact cũ thiếu trường này vẫn được kiểm theo đủ điều kiện completion. `maxRetries` phải là số nguyên không âm và đủ cho số retry đã ghi. Mọi clean benchmark phải có `status429Count` và `backoffMsTotal` đúng bằng 0. Gate cũng đòi đúng một row cho mọi cặp provider × cỡ batch, đủ fault injection và rate-limit evidence, đúng `segmentsPerRun`, `batchesPerRun`, đủ số measurement cho batch latency, attempt latency và wall time, không lỗi provider, và integrity sạch. Artifact thiếu trường, có row thừa, có `null`, số không hữu hạn, lỗi được khai báo trong `errors` nhưng `errorCount` bằng 0, fault hoặc rate-limit không dùng batch 10, hoặc integrity mâu thuẫn đều trả `ok: false` kèm chẩn đoán thay vì throw.

Khi chạy qua CLI, `benchmarkConfig.evaluationMode` là `completion` chỉ khi `scenario=ok`, có fault injection và `repetitions` ít nhất 5. Lượt ít hơn 5 lần lặp là `smoke` kể cả khi vẫn chạy fault injection và rate-limit injection. Evaluator smoke vẫn kiểm hai nhóm evidence đó khi `includeFaultInjection=true`. Lượt bỏ fault injection hoặc chạy negative scenario cũng là `smoke`. Nhãn hiện có phải khớp mode đánh giá. Completion vẫn từ chối artifact ít hơn 5 lần lặp kể cả khi artifact thiếu nhãn. Với `scenario=ok`, smoke vẫn đòi benchmark sạch. Negative smoke không bị đánh trượt chỉ vì HTTP lỗi giả đã chích, nhưng với `scenario=http-500` mỗi row phải ghi đúng lỗi HTTP 500 và integrity incomplete. Artifact đó vẫn không phải evidence hoàn thành và bị gate completion mặc định từ chối.

Ca negative CLI smoke dùng các cờ sau và mong đợi mã thoát 0 khi harness ghi đúng evidence lỗi giả:

```sh
node spikes/batch-translation/harness.mjs /tmp/batch-results.json --scenario=http-500 --repetitions=1 --skip-fault-injection
```

## Độ trễ và số request trong mock

Bảng này gom latency của từng batch qua 5 lần lặp. `batch p50` và `batch p95` là thời gian một batch hoàn thành, gồm request HTTP local và parser. `wall median` là thời gian trung vị để dịch đủ 300 segment trong một lần lặp. Các request trong một lần lặp chạy tuần tự.

| Provider | Batch | Request/run | Batch p50 ms | Batch p95 ms | Batch min-max ms | Wall median ms | Wall min-max ms | 429 | HTTP error |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| gtx | 1 | 300 | 1,686 | 2,147 | 0,506-28,697 | 508,784 | 491,999-648,001 | 0 | 0 |
| gtx | 10 | 30 | 1,830 | 1,895 | 0,620-4,384 | 55,766 | 50,481-57,821 | 0 | 0 |
| gtx | 50 | 6 | 2,174 | 2,633 | 2,119-5,453 | 13,293 | 13,212-18,547 | 0 | 0 |
| gtx | 100 | 3 | 2,714 | 3,737 | 2,651-4,214 | 9,229 | 8,306-10,627 | 0 | 0 |
| openai | 1 | 300 | 1,811 | 1,968 | 0,658-11,029 | 541,191 | 535,867-569,446 | 0 | 0 |
| openai | 10 | 30 | 1,920 | 2,409 | 0,798-3,946 | 59,711 | 55,672-63,934 | 0 | 0 |
| openai | 50 | 6 | 2,073 | 2,468 | 0,868-11,867 | 12,811 | 10,835-21,979 | 0 | 0 |
| openai | 100 | 3 | 2,167 | 2,252 | 2,114-2,258 | 6,657 | 6,622-6,727 | 0 | 0 |

Cách đọc con số này rất hẹp. Batch lớn làm giảm số request nên wall time của mock giảm. Đó là hệ quả trực tiếp của số lần khởi tạo request loopback. Mock không mô phỏng hàng đợi rate limit, suy giảm chất lượng dịch, giới hạn token, độ trễ mạng internet hay khả năng giữ ranh giới dòng của provider thật. Vì vậy bảng này không chọn cỡ batch cuối cùng.

## Kích thước URL GET của gtx trong mock

Bảng này đo độ dài byte của URL đầy đủ sau khi URL-encode `q`. URL gồm origin của mock local, nên con số không phải giới hạn của Google. Phần query chiếm gần hết kích thước ở batch lớn.

| Batch | Request/run | URL p50 bytes | URL p95 bytes | URL min-max bytes |
|---:|---:|---:|---:|---:|
| 1 | 300 | 220 | 224 | 210-224 |
| 10 | 30 | 1564 | 1564 | 1545-1564 |
| 50 | 6 | 7544 | 7544 | 7485-7544 |
| 100 | 3 | 15019 | 15019 | 14911-15019 |

Batch 100 tạo URL khoảng 15 KB trong fixture này. Mock local chấp nhận request đó. Kết quả này không chứng minh Google hay một proxy trung gian chấp nhận URL cùng cỡ.

## Kiểm tra id, thứ tự và output sai kiểu

Mỗi kịch bản `missing`, `duplicate` và `reorder` chạy trên 300 segment với batch 10, tức 30 batch. Mock làm hỏng một phần tử ở mỗi batch.

| Provider | Kịch bản mock | Response trả về | Thiếu | Trùng id | Sai thứ tự | Không rõ nguồn | Sai kiểu/trống | Hợp lệ |
|---|---|---:|---:|---:|---:|---:|---:|---|
| gtx | missing | 270 | 30 | 0 | 0 | 0 | 0 | false |
| gtx | duplicate | 330 | 0 | 30 | 0 | 0 | 0 | false |
| gtx | reorder | 300 | 0 | 0 | 30 | 0 | 0 | false |
| openai | missing | 270 | 30 | 0 | 0 | 0 | 0 | false |
| openai | duplicate | 330 | 0 | 30 | 0 | 0 | 0 | false |
| openai | reorder | 300 | 0 | 0 | 30 | 0 | 0 | false |

OpenAI-compatible dùng `id` trong JSON schema, nên kiểm tra này trực tiếp phản ánh ràng buộc cần có trong provider dịch. `gtx` không có trường id. Fixture tổng hợp chèn marker `#0001` vào `sourceText`, còn mock giữ nguyên marker trong output. Cơ chế này chứng minh bộ đếm hoạt động khi có tín hiệu ổn định. Cơ chế này không chứng minh gtx thật giữ marker, giữ dòng hay giữ thứ tự.

Hai ca kiểm tra riêng bằng mock:

- `invalid-items` làm một item OpenAI có `text` rỗng và một item có `text: null`. Tổng hợp có `invalid > 0`, `valid: false` và không làm hỏng phép đếm output.
- `invalid-shape` làm trường `translations` của OpenAI không còn là array. Batch bị đánh dấu lỗi `invalid_translation_items`, integrity là `incomplete`, không hợp lệ và không làm crash harness.
- `drop-marker` làm một dòng gtx mất marker. Tổng hợp có `valid: false`, đồng thời `wrongOrder` và `unknown` là `null` vì output không còn đủ tín hiệu để xác định thứ tự.

## 429 và backoff

Mock `rate-limit-after-3` cho 3 request đầu thành công, trả một response 429 kèm `Retry-After: 1` ở request thứ tư, rồi phục vụ bình thường. Cả hai provider đều hoàn thành 30 batch sau khi thử lại.

| Provider | Batch | Batch hoàn thành | Attempt | Retry | 429 | Request thành công trước 429 | Backoff ms | Wall ms | Lỗi cuối |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| gtx | 10 | 30/30 | 31 | 1 | 1 | 3 | 1000 | 1056,191 | none |
| openai | 10 | 30/30 | 31 | 1 | 1 | 3 | 1000 | 1058,438 | none |

Chính sách backoff hiện có trong bộ chạy thử:

1. Nếu response có `Retry-After`, chờ đúng giá trị đó.
2. Nếu không có `Retry-After`, chờ lũy tiến 250 ms, 500 ms, tối đa 2000 ms.
3. Thử lại tối đa 2 lần cho một batch.
4. Nếu vẫn gặp 429, báo lỗi cho người dùng thay vì bỏ câu.

Test `429 responses use Retry-After backoff and then succeed` chứng minh chờ thật bằng cách kiểm tra `backoffMs = 1000` và `wallMs >= 900`.

Mẫu thông báo hiện có trong bộ chạy thử:

- `Google tạm giới hạn (429), thử lại sau 30 giây`
- `AI tạm giới hạn (429), thử lại sau 30 giây`
- `AI: HTTP 401, key sai`

## Đề xuất tạm cho PR Provider dịch

Các đề xuất này là quyết định cài đặt an toàn, không phải kết luận hiệu năng từ mock.

- Giữ `batchSize` là cấu hình nội bộ. Dùng 10 làm mặc định ban đầu vì cỡ này giảm số request 10 lần và giới hạn một batch lỗi trong 10 segment.
- Với API kiểu OpenAI, bắt buộc JSON schema có `id`. Chỉ chấp nhận batch khi mọi item có `id` hợp lệ, `text` là chuỗi không rỗng, mỗi `id` xuất hiện đúng một lần và đúng thứ tự tương đối.
- Với `gtx`, chưa bật batch lớn như một quyết định cuối cùng. Trước hết cần đo trên endpoint thật xem newline có được giữ, response có tách hay gộp dòng, và marker vị trí có sống sót qua bản dịch không. Nếu không có tín hiệu ổn định, batch `gtx` chỉ có thể kiểm tra số dòng, không kiểm chứng được đúng segment nào bị trùng hoặc đổi chỗ.
- Khi response lỗi integrity, không dùng bản dịch batch đó cho người xem. Có thể thử lại batch nhỏ hơn hoặc chia về batch 1, nhưng chiến lược này cần đo trên provider thật trước khi chốt.
- Cần đo giới hạn URL thật trước khi dùng batch 50 hoặc 100 cho `gtx`. Fixture offline đã tạo URL khoảng 7,5 KB và 15 KB cho hai cỡ này.

## Chưa đo trên provider thật

Những câu hỏi sau vẫn mở và cần một lượt spike có provider thật:

- Số request trước khi gặp 429 của `gtx` và của provider OpenAI-compatible.
- p50 và p95 thật cho batch 1, 10, 50 và 100.
- Khả năng giữ newline, thứ tự câu và marker vị trí của `gtx`.
- Mức độ tuân thủ JSON schema và giữ `id` của model OpenAI-compatible được chọn.
- Ảnh hưởng của batching tới chất lượng dịch, đặc biệt với câu phụ thuộc ngữ cảnh lân cận.
- Giới hạn URL khi batch 50 hoặc 100 qua GET của `gtx`.
- Token usage, chi phí và billing của provider có key.

Vì những lỗ hổng này, spike chưa đưa ra baseline hiệu năng thật. Baseline hiện có chỉ là baseline của bộ chạy thử offline.
