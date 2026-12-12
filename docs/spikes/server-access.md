# Spike gọi server từ extension MV3

Người dùng DubFlow cài extension, trỏ tới một server tự chạy và mong việc phát lồng tiếng "chỉ hoạt động" bất kể server nằm ở loopback, máy khác trong LAN hay sau Tailscale. Spike này đo xem kiến trúc MV3 trong Plan có thật sự gọi được server như thiết kế hay không, ba đường phát audio tốn bao nhiêu thời gian, và service worker chết giữa job dài thì job có sống sót không.

## Giới hạn của phép đo này

Phép đo chạy trên một máy Linux aarch64 (4 CPU, 23 GB RAM) không có giao diện đồ hoạ, dùng Chromium 159.0.8154.6 (Chrome for Testing, arm64) qua Playwright 1.65.2 ở chế độ headless. Server là fixture loopback do spike tự tạo, audio là PCM WAV tổng hợp. Trang YouTube là fixture HTTPS loopback với chứng chỉ tự ký, ánh xạ qua `--host-resolver-rules`, vì `context.route()` của Playwright được xác nhận làm Chromium bỏ preflight và vô hiệu phép đo.

Vì vậy kết quả chỉ phủ đúng một ô trong ma trận Plan yêu cầu: đích `127.0.0.1`, Chromium headless trên Linux. Các đích IP LAN, Tailscale, `tailscale serve`, reverse proxy, Chrome/Edge có giao diện, Windows và macOS chưa được đo. Mỗi mục dưới đây ghi rõ phần chưa đo thay vì suy diễn.

Một giới hạn riêng cần nêu trước: `--host-resolver-rules` ánh xạ `www.youtube.com` về `127.0.0.1`, nên cả trang nguồn lẫn server đích đều nằm trên loopback. Harness không tạo được request từ một địa chỉ công khai thật tới loopback, do đó toàn bộ câu hỏi Local Network Access nằm ngoài khả năng đo của môi trường này, theo cả hai chiều.

## Cách chạy lại

```
cd spikes/server-access
npm ci
npx playwright install chromium   # tải Chrome for Testing vào ~/.cache/ms-playwright
node probe.mjs                    # ma trận + playback + lifecycle, ghi results.json, khoảng 3 phút
node probe.mjs --lifecycle        # chỉ lifecycle có CDP, ghi lifecycle-results.json, không ghi đè results.json
node check-results.mjs            # kiểm results.json offline, exit nonzero khi lỗi
node check-lifecycle-results.mjs  # kiểm lifecycle-results.json offline
node check-lifecycle-results.mjs --selftest  # mutation tests cho checker lifecycle
node apn-probe.mjs no-apn         # control âm tính, xem mục Local Network Access
node apn-probe.mjs apn            # control dương tính
```

Cần `openssl` trong PATH để sinh chứng chỉ tự ký cho fixture HTTPS. `probe.mjs` sinh 4 biến thể extension unpacked (không host permission, `host_permissions` loopback, `optional_host_permissions` chưa cấp, `optional_host_permissions` định cấp), nạp vào Chromium, mở fixture YouTube và đo từng ngữ cảnh. Mọi request tới server fixture được ghi lại phía server trong `results.json` (232 request trong lần chạy này) để đối chiếu với những gì client tự báo.

## Ma trận ngữ cảnh × biến thể manifest, đích 127.0.0.1

Mỗi ô chạy 8 scenario: GET health không auth, GET/POST/PUT/DELETE có Bearer token hợp lệ, token sai (401), rate limit (429) và lỗi server (500). Kết quả giống nhau ở cả 8 scenario trong cùng một ô, nên bảng gom theo ngữ cảnh.

| Biến thể | Ngữ cảnh | Client nhận | Preflight mỗi request có auth | Origin server thấy | Sec-Fetch-Site |
|---|---|---|---|---|---|
| không host permission | service worker | đúng mã 200/401/429/500 | 1 | `chrome-extension://<id>` | `cross-site` |
| không host permission | iframe extension | đúng mã 200/401/429/500 | 1 | `chrome-extension://<id>` | `cross-site` |
| không host permission | content script | `TypeError: Failed to fetch` | 1 (preflight tới server, request thật không) | `https://www.youtube.com:<port>` ở preflight | `cross-site` |
| không host permission | trang (page) | `TypeError: Failed to fetch` | 1 (preflight tới server, request thật không) | `https://www.youtube.com:<port>` ở preflight | `cross-site` |
| `host_permissions` loopback | service worker | đúng mã 200/401/429/500 | 0 | không có Origin với GET/DELETE, có Origin extension với POST/PUT | `none` |
| `host_permissions` loopback | iframe extension | đúng mã 200/401/429/500 | 0 | như trên | `none` |
| `host_permissions` loopback | content script | `TypeError: Failed to fetch` | 1 | `https://www.youtube.com:<port>` ở preflight | `cross-site` |
| `host_permissions` loopback | trang (page) | `TypeError: Failed to fetch` | 1 | `https://www.youtube.com:<port>` ở preflight | `cross-site` |
| `optional_host_permissions` chưa cấp | mọi ngữ cảnh | giống hệt biến thể không host permission | như trên | như trên | như trên |
| `optional_host_permissions` định cấp | mọi ngữ cảnh | giống hệt biến thể chưa cấp | như trên | như trên | như trên |

Ba điểm cần đọc đúng từ bảng này.

Một, biến thể "định cấp" không đo được trạng thái đã cấp. `chrome.permissions.request` trong headless không hiện hộp thoại và promise không resolve, trạng thái quan sát được là `granted: false, requestState: "pending"`. Vì quyền chưa bao giờ được cấp, hàng cuối thực chất đo lại trạng thái chưa cấp. Không có bằng chứng nào trong spike này về `optional_host_permissions` khi đã cấp thật, và kết quả của biến thể `host_permissions` tĩnh không suy ra được gì cho trạng thái đó vì hai cơ chế cấp quyền khác nhau.

Hai, content script và trang thất bại trong mọi biến thể, kể cả khi extension có `host_permissions` loopback. Fetch từ content script chạy dưới origin của trang YouTube chứ không phải origin extension, nên quyền host của extension không áp dụng. Đây là bằng chứng đo được cho giả định kiến trúc trong Plan: content script không gọi thẳng server.

Ba, trong fixture này nguyên nhân chặn là luật Origin của server. Server fixture trả 403 không kèm CORS cho mọi Origin không phải `chrome-extension://`, nên preflight thất bại và client chỉ thấy `Failed to fetch`. Đây là hành vi CORS thuần tuý, không liên quan Local Network Access.

## Host trong log loopback

Log server xác nhận mọi request thật chạm server trong artifact đều mang Host loopback dạng `127.0.0.1:<server-port>`. Port thay đổi theo lần chạy. `results.json` dùng port 34249, còn `lifecycle-results.json` dùng port 46873.

| Ngữ cảnh | Method và request | Host server thấy |
|---|---|---|
| service worker hoặc iframe extension | GET, POST, PUT và DELETE thật | `127.0.0.1:<server-port>` |
| service worker hoặc iframe extension | OPTIONS preflight khi biến thể cần preflight | `127.0.0.1:<server-port>` |
| content script hoặc trang | GET `/v1/health` không auth, là request đơn giản chạm server | `127.0.0.1:<server-port>` |
| content script hoặc trang | GET, POST, PUT và DELETE có header custom | request thật không chạm server nên không có Host của request thật. OPTIONS preflight chạm server với `127.0.0.1:<server-port>` |
| playback và job lifecycle | GET media, GET job status và POST job start chạm server | `127.0.0.1:<server-port>` |

Không có Host nào khác loopback trong hai artifact. Kết quả này chỉ xác nhận đích loopback của fixture, không nói gì về Host khi server nằm trong LAN hay Tailscale.

## Local Network Access

Câu hỏi Local Network Access không đo được trong môi trường này. Nguyên nhân nằm ở harness: `--host-resolver-rules` ánh xạ `www.youtube.com` về `127.0.0.1`, nên trang nguồn không phải một địa chỉ công khai thật và harness không tạo được tình huống mà cơ chế Local Network Access nhắm tới. `apn-probe.mjs` được viết để làm control âm/dương cho câu hỏi này (server cố ý trả CORS cho origin YouTube, chạy có và không có header `Access-Control-Allow-Private-Network`), nhưng vì cùng giới hạn đó, kết quả của nó không là bằng chứng theo hướng nào về Local Network Access và không dùng để kết luận. Artifact được giữ lại chỉ để tái dùng khi có môi trường thích hợp.

Một quan sát vẫn còn giá trị vì nó thuần về CORS, đo được từ log phía server trong ma trận chính: request đơn giản không cần preflight (GET health) thực sự chạm tới server kèm `Origin: https://www.youtube.com:<port>` trước khi trình duyệt chặn response phía client. Với request có header custom, preflight chạm tới server nhưng request thật thì không nếu preflight thất bại. Luật Origin của server vì vậy bắt buộc phải kiểm cả request thật chứ không riêng preflight, đúng như mục "Truy cập server" trong Plan quy định.

Phần chưa đo: toàn bộ hành vi Local Network Access trên Chrome và Edge, gồm hộp thoại hỏi quyền, hành vi khi người dùng từ chối, và mọi đích không phải loopback. Cần browser có giao diện và một trang nguồn không nằm trên loopback.

## Mixed content

Đích `http://127.0.0.1` là potentially trustworthy nên không có dấu hiệu mixed content nào trong toàn bộ phép đo, kể cả khi fetch xuất phát từ fixture HTTPS. Đích `http://<tên máy LAN>` theo spec sẽ là mixed content khi gọi từ trang HTTPS hoặc iframe extension nhúng trong trang HTTPS, nhưng spike này không đo được vì không có máy thứ hai.

## Service worker đọc mã lỗi và header expose

Với server trả CORS và `Access-Control-Expose-Headers` đúng như thiết kế API lõi, service worker và iframe extension trong mọi biến thể đều đọc được:

- mã 401 thật khi token sai, không phải `Failed to fetch`
- mã 429 kèm `Retry-After: 17` đọc được đúng giá trị
- mã 500 đọc được như response bình thường
- `X-Duration-S: 0.125` trên endpoint probe

Đây là xác nhận trực tiếp cho yêu cầu trong Plan rằng thiếu CORS trên response lỗi sẽ làm UI không phân biệt được "token sai" với "không kết nối được". Trong phép đo này, mọi lỗi có CORS đều phân biệt được.

## Ba đường phát với clip 200 KB và đoạn nền 30 s

Fixture: clip PCM WAV mono 16-bit 44100 Hz, 200000 byte, dài 2,267 s. Đoạn nền PCM WAV mono 16-bit 8000 Hz, 480044 byte, dài 30 s. Mỗi đường chạy 5 lần cho mỗi loại. Mọi phép đo playback đều chạy trong ngữ cảnh extension (service worker và iframe) vì content script và trang không gọi được server theo kết quả ma trận ở trên.

Khoảng thời gian gọi là "startup" trong bảng được định nghĩa khác nhau giữa các đường và không phải thời điểm người nghe thực sự nghe thấy tiếng:

- Đường A bắt đầu đếm trong content script ngay trước `chrome.runtime.sendMessage`, nên bao gồm cả vòng message tới service worker.
- Đường B và C bắt đầu đếm bên trong iframe extension, ngay trước khi fetch hoặc trước khi đặt `src`.
- Đường A và B dừng đếm tại thời điểm gọi `source.start()` trên WebAudio.
- Đường C dừng đếm tại thời điểm promise của `audio.play()` resolve.

Vì điểm bắt đầu và điểm dừng khác nhau, các con số startup giữa các đường không so trực tiếp với nhau. Bảng chỉ liệt kê số đo từng đường.

| Đường | Media | startup p50 (ms) | startup p95 (ms) | fetch p50 (ms) | decodeAudioData p50 (ms) | preflight mỗi URL | GET mỗi URL | lỗi |
|---|---|---|---|---|---|---|---|---|
| A, service worker fetch rồi base64 qua message | clip 200 KB | 16 | 88 | 4 | 3 | 1 | 1 | 0/5 |
| A | nền 30 s | 60 | 68 | 5 | 39 | 1 | 1 | 0/5 |
| B, iframe extension fetch thẳng rồi WebAudio | clip 200 KB | 9 | 15 | 4 | 4 | 1 | 1 | 0/5 |
| B | nền 30 s | 45 | 46 | 5 | 40 | 1 | 1 | 0/5 |
| C, `<audio src>` trong iframe với URL ký | clip 200 KB | 7 | 12 | n/a | n/a | 0 | 1 | 0/5 |
| C | nền 30 s | 8 | 11 | n/a | n/a | 0 | 1 | 0/5 |

Chi tiết đáng chú ý.

Ở đường A với đoạn nền 480 KB, ba thành phần riêng của chi phí base64 đo được là: encode trong service worker p50 5 ms, truyền message sau khi encode xong p50 7 ms, decode base64 phía content script p50 3 ms. Ba con số này đo ở các bước khác nhau của một lần chạy và không cộng lại để suy ra tổng chi phí hay nguyên nhân chênh lệch giữa các đường. AudioContext ở trạng thái `running` trong mọi lần đo A và B, và `decodeAudioData` cho đoạn nền 30 s có p50 khoảng 39 đến 40 ms trong cả hai đường. Lần chạy đầu tiên của đường A với clip có startup 88 ms, các lần sau trong cùng đường chỉ còn 14 đến 19 ms.

Ở đường C, log phía server xác nhận request không mang Origin, không mang `Authorization`, `Sec-Fetch-Mode: no-cors`, `Sec-Fetch-Dest: audio` và không có preflight. Hệ quả an ninh: server không thể dùng luật Origin cho endpoint URL ký, lớp bảo vệ duy nhất là chữ ký `sig` và hạn `exp`, đúng giả định của Plan. Hệ quả chức năng: audio qua media element không cho truy cập byte, nên không phân tích hay trộn bằng WebAudio được, và media cross-origin no-cors đưa vào `createMediaElementSource` sẽ câm. Lưu ý phạm vi: fixture chỉ mock URL ký (chấp nhận `sig=fixture` bất kỳ), nên kết quả đường C mới chỉ kiểm chứng cơ chế phát bằng media element, chưa kiểm chứng thiết kế HMAC thật.

Chi phí preflight trên mỗi URL clip mới, đo bằng khoảng cách thời gian giữa preflight và request thật trong log server, là p50 khoảng 1 ms trên loopback. Con số này chỉ có nghĩa cho loopback, vì nó gần như thuần RTT nội bộ. Chi phí khi server ở LAN hay Tailscale chưa đo được.

## Vòng đời service worker với job 62 s

Có hai artifact cho cùng một câu hỏi.

`results.json` là artifact lịch sử. Trong artifact đó, client chỉ poll `/v1/jobs/status` lần đầu sau 63,5 s nên boot mới đã đọc ngay trạng thái `complete`. Artifact này không chứng minh worker mới đọc đúng job còn `running` giữa chừng, và không ghi response CDP của thao tác ép dừng. Artifact được giữ nguyên làm mốc lịch sử, không dùng để kết luận yêu cầu restart giữa job.

`lifecycle-results.json` là phép thử riêng, chạy trên một bản copy `/tmp` của `spikes/server-access` với Chromium fixture loopback và profile tạm. Kịch bản gồm 3 lượt liên tiếp:

1. Content script bảo service worker POST `/v1/jobs/start` với `durationMs` 62000. Server fixture giữ trạng thái job và trả 202 ngay.
2. Sau 35 s, harness gọi CDP `Target.getTargets`, gửi `Target.closeTarget` cho service worker target, rồi gọi lại `Target.getTargets` cho tới khi target đó biến mất hoặc hết 5 s.
3. Ngay sau khi target biến mất, client poll `/v1/jobs/status` qua `chrome.runtime.sendMessage`. Poll này đánh thức một evaluation service worker khác và phải đọc đúng `jobId` còn `running` trước khi đủ 62 s.
4. Sau 63,5 s tính từ lúc start, client poll lại cho tới khi server báo `complete`.

| Lần | response `Target.closeTarget` | target trong `Target.getTargets` sau close | boot early khác boot start | early server báo | final server báo |
|---|---|---|---|---|---|
| 1 | `{success: true}` | biến mất sau 252 ms | có | `job-1`, running, 35310 ms | `job-1`, complete, 63511 ms |
| 2 | `{success: true}` | biến mất sau 251 ms | có | `job-2`, running, 35304 ms | `job-2`, complete, 63513 ms |
| 3 | `{success: true}` | biến mất sau 252 ms | có | `job-3`, running, 35307 ms | `job-3`, complete, 63507 ms |

3/3 lượt đạt điều kiện chặt hơn. Evaluation trả lời poll early có `bootId` khác `bootId` lúc start, đọc đúng `jobId` còn `running` ở khoảng 35,3 s, và cùng evaluation đó vẫn đọc `complete` sau 63,5 s trong lần chạy này. Log server có một response `running` và một response `complete` cho đúng `jobId`, với `elapsedMs` khớp từng giá trị client nhận. Mọi POST và GET job đều mang Host `127.0.0.1:46873`, Origin extension và Bearer token hợp lệ. OPTIONS preflight chỉ dùng để kiểm CORS và không mang Bearer token. `check-lifecycle-results.mjs --selftest` chạy 15 mutation in-memory. Bộ mutation gồm early đã `complete`, boot trùng, sai `jobId`, thiếu response `Target.closeTarget`, close báo thất bại, target vẫn còn sau close, sai Host, log server không tương ứng, `earlyStatus.bootId` trùng hoặc thiếu độc lập với các trường tổng hợp, `start.bootId` bị sửa độc lập và `earlyPollElapsedMs` âm. Cả 15 mutation đều bị phát hiện.

Cần đọc `bootId` đúng phạm vi. `bootId` là id ngẫu nhiên do mỗi evaluation service worker tự sinh khi boot. Boot khác chứng minh response early do một evaluation khác trả lời. Nó không chứng minh worker trước chết vì `Target.closeTarget`, timeout tự nhiên hay một nguyên nhân khác. Bằng chứng về thao tác ép dừng là response `{success: true}` của `Target.closeTarget` và response `Target.getTargets` sau đó không còn target. Spike không suy ra nguyên nhân worker chết từ boot ID.

Giới hạn còn lại không đổi. Harness đo pattern "trạng thái server, poll khôi phục" chứ không đo một fetch kéo dài 60 s trong service worker, vì thiết kế đã chọn không dùng kết nối dài. Phép đo cũng không trả lời worker sẽ tự dừng sau bao lâu khi rảnh.

## Phím tắt Ctrl+Shift+Y

`chrome.commands.getAll()` trong cả 4 biến thể đều báo lệnh `toggle-dubflow` đăng ký thành công với shortcut `Ctrl+Shift+Y`. Tuy nhiên tổ hợp phím tổng hợp qua `page.keyboard` của Playwright không kích hoạt được event command trong headless, delta sự kiện là 0/4 biến thể. Kết luận đo được: manifest hợp lệ và lệnh được browser chấp nhận ở API level trên Linux. Kết luận chưa đo được: phím có thực sự bắn khi người dùng bấm, xung đột phím trên Windows/macOS, `Command+Shift+Y` trên macOS và hành vi trên Edge. Plan cũng yêu cầu bảng phím nào bị bỏ (`shortcut ""`), spike này chỉ thử một tổ hợp nên chưa có dữ liệu phím bị bỏ.

## Kết luận

### (a) Giữ "CORS, không host permission" hay chuyển `optional_host_permissions`

Khuyến nghị tạm thời: giữ "CORS, không host permission" làm mặc định, đúng đề xuất của Plan. Bằng chứng đo được trên loopback: cơ chế CORS-only hoạt động đầy đủ trong service worker và iframe extension, mọi mã lỗi và header expose đọc được, preflight tốn khoảng 1 ms mỗi URL mới ở loopback và nhờ `Access-Control-Max-Age` có thể giảm thêm. Riêng với `host_permissions` tĩnh, preflight biến mất hoàn toàn và `Sec-Fetch-Site` đổi thành `none`. Trạng thái `optional_host_permissions` đã cấp chưa từng được đo trong spike này, nên chưa có bằng chứng gì về phương án đó, và quyết định cuối cùng cần thêm số RTT preflight trên đích LAN/Tailscale.

### (b) Đường phát

Khuyến nghị tạm thời: đường A, service worker fetch rồi gửi base64 qua message, content script phát bằng WebAudio. Căn cứ kiến trúc: đường A đi qua service worker nên không phụ thuộc mixed content của iframe nhúng trong trang HTTPS, vốn là rủi ro đã nêu trong Plan cho đường B và C với đích `http://<tên máy>`, và không cần ngoại lệ xác thực URL ký của đường C. Về chi phí, các thành phần base64 đo được ở kích thước fixture là vài ms mỗi bước, nhưng số startup giữa các đường không so trực tiếp được nên latency không phải căn cứ chọn. Khuyến nghị này chưa chốt: điều kiện "chạy được với cả 5 đích" của Plan mới xác nhận được cho đích loopback, bốn đích còn lại chưa đo.

### Trả lời các giả định kiến trúc trong Plan

| Giả định trong Plan | Kết quả spike trên loopback Chromium headless |
|---|---|
| Content script không gọi thẳng server vì Origin trang YouTube | xác nhận, nguyên nhân đo được là luật Origin server |
| Service worker gọi server không cần host permission nhờ CORS | xác nhận |
| Mọi mã lỗi đọc được nếu server trả CORS kể cả trên lỗi | xác nhận |
| Job không mất khi service worker chết nhờ trạng thái phía server | xác nhận 3/3 trong phép lifecycle có CDP |
| `host_permissions` khử preflight | xác nhận với quyền tĩnh |
| `<audio>` không gửi Authorization và không mang Origin | xác nhận phía server |
| Chrome chặn fetch từ content script tới loopback do Local Network Access | không đo được trong môi trường này |

## Phần chưa đo, cần môi trường khác

1. Bốn đích còn lại của ma trận Plan: IP LAN qua HTTP, Tailscale HTTP cả IP lẫn MagicDNS, Tailscale HTTPS qua `tailscale serve`, tên miền sau reverse proxy. Cần máy thứ hai thật.
2. Toàn bộ hành vi Local Network Access, vì harness loopback không tạo được request từ địa chỉ công khai thật. Cần browser có giao diện và trang nguồn không nằm trên loopback.
3. `chrome.permissions.request` với `optional_host_permissions` được cấp thật qua nút bấm. Headless không hiện hộp thoại nên trạng thái đã cấp chưa từng được đo.
4. Phím tắt thực bấm trên Windows, Linux có giao diện và macOS, cả Chrome lẫn Edge, gồm bảng phím bị bỏ.
5. Chi phí preflight theo RTT thật khi server ở xa, vốn là đầu vào để quyết định cuối cùng giữa CORS-only và `optional_host_permissions`.
6. Đối chiếu với phép đo trước trong `docs/archive/plan-before-cleanup.md` theo yêu cầu của Plan, hiện chưa làm.

## Artifact

- `spikes/server-access/probe.mjs`: harness chính, sinh 4 biến thể extension, fixture server loopback, fixture YouTube HTTPS. Chế độ `--lifecycle` chỉ chạy phép restart service worker và ghi `lifecycle-results.json`.
- `spikes/server-access/check-results.mjs`: kiểm `results.json` offline, exit nonzero khi thiếu mẫu, sai mã, thiếu header, job sai id hoặc boot không đổi.
- `spikes/server-access/apn-probe.mjs`: control âm/dương cho câu hỏi Local Network Access, chưa dùng được trong môi trường loopback, giữ lại để tái dùng.
- `spikes/server-access/results.json`: toàn bộ log 232 request phía server và số đo client của lần chạy ngày 2026-12-12, mất 192 s. Artifact lịch sử này được giữ nguyên.
- `spikes/server-access/lifecycle-results.json`: log 15 request phía server, response CDP và kết quả 3 lượt restart giữa job, mất 191113 ms trên bản copy `/tmp`.
- `spikes/server-access/check-lifecycle-results.mjs`: kiểm `lifecycle-results.json` offline và có 15 mutation test trong bộ nhớ.
- `spikes/server-access/apn-no-apn.json`, `spikes/server-access/apn-with-apn.json`: kết quả control, không mang ý nghĩa kết luận về Local Network Access trong môi trường này.
