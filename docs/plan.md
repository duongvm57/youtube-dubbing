# Kế hoạch youtube-dubbing

File này ghi các quyết định đã duyệt: kiến trúc, mô hình dữ liệu, API, các PR theo thứ tự merge và tiêu chí xong của từng PR. Bằng chứng đo được, phản biện và lịch sử review nằm ở [`archive/`](archive/README.md). Không cần đọc archive để làm PR.

## Kiến trúc

```
Tab YouTube
 ├─ main-world.js (MAIN world): đọc player response, chặn response timedtext của player
 ├─ content.js (isolated): nút player, overlay phụ đề, Scheduler (state machine),
 │     phát TTS + nền (đường phát do spike gọi server chốt), khớp nhịp, âm lượng
 │        │ chrome.runtime messaging (chỉ lệnh điều khiển và clip nhỏ)
 ├─ service worker: gọi server tại ServerEndpoint.url, gọi dịch (gtx / kiểu OpenAI),
 │     cache bản dịch (IndexedDB), chrome.commands, settings
 └─ popup + trang cài đặt: chế độ, giọng, provider, key, âm lượng, kiểu phụ đề,
       URL server (mặc định local) + token
            │ HTTP(S) tới URL người dùng chọn: Bearer + Origin nếu có + Host theo danh sách
            │ server trả CORS cho chrome-extension://*, extension không cần host permission
Server (Python, FastAPI/uvicorn). Một bản build, chạy ở ba chỗ:
   local:      bind 127.0.0.1 (mặc định). Docker local: trong container bind 0.0.0.0,
               publish -p 127.0.0.1:<port>:<port>, YD_PUBLISHED=loopback
   mạng riêng: bind IP LAN / IP Tailscale / 0.0.0.0, hoặc 127.0.0.1 sau `tailscale serve` (HTTPS)
   internet:   bind 127.0.0.1 sau reverse proxy TLS (ví dụ Caddy) có tên miền
 ├─ Auth: credential → Principal{id, role} (v1: token; sau: session tài khoản)
 ├─ TTS worker: model nạp lúc khởi động, một stream, hàng đợi theo hạn phát dueS,
 │     khoá theo (principal, sid)
 ├─ Source fetcher: nhận videoId, tự lấy audio và phụ đề dự phòng bằng yt-dlp phiên bản ghim,
 │     có lệnh cập nhật
 ├─ Separation worker: chính sách ưu tiên CPU do spike model chọn, giới hạn luồng, chia đoạn 30 s
 └─ Cache manager: <data_dir>/{models,clips,bg,src,captions}, LRU theo lần dùng cuối, trần dung lượng.
       Khoá theo nội dung hoặc videoId, dùng chung cho mọi principal
```

Content script không gọi thẳng server. Chrome chặn fetch từ content script tới loopback và mạng riêng. Khi người dùng đã cấp quyền Local Network Access, request vẫn mang Origin của trang YouTube nên luật Origin chặn. Service worker gọi server. Iframe extension chỉ gọi server nếu spike gọi server chọn đường phát B hoặc C.

| Việc | Nơi chạy | Lý do |
|---|---|---|
| Lấy phụ đề | MAIN world trước, server yt-dlp dự phòng | Cần ngữ cảnh trang, nhưng ngữ cảnh trang chưa chắc đủ |
| Gộp cue thành câu | Extension | Dữ liệu thuần, test bằng fixture |
| Dịch | Service worker | "Chỉ phụ đề" không cần server. Key lưu trong `chrome.storage.local` |
| TTS, lấy audio nguồn, tách nền, cache audio | Server | |
| Quyết định phát, pause, đổi tốc độ | Content script | Chỉ một nơi ra quyết định |

### Mô hình dữ liệu

PR khung dự án khai báo các type này trước mọi logic.

- `CaptionTrack{videoId, lang, kind: manual|asr, source: page|server}` → `Cue{id, startS, endS, text}[]`.
  - Event json3 chỉ chứa xuống dòng bị bỏ khi chuyển thành `Cue`.
  - `startS = tStartMs/1000`.
  - `endS = min(tStartMs + dDurationMs, tStartMs của cue có chữ kế tiếp)/1000`. Cue ASR cuộn và chồng lên nhau, nên dùng thẳng `dDurationMs` sẽ cho hai câu cùng hiện. Cue thủ công gần như không chồng nên quy tắc này không đổi chúng.
  - Một hàm duy nhất làm phép chuyển này. PR khung dự án khai báo nó. PR phụ đề qua server và PR lấy phụ đề dùng chung hàm và bộ fixture kiểm.
- → `Segment{id, startS, endS, cueIds, sourceText}`: câu sau khi gộp.
- → `Translation{segmentId, provider, model, text}`.
- → `Clip{id = sha256(modelRev, voice, normText), durationS}`. Id theo nội dung nên clip dùng lại được sau khi tua, miễn là đúng bản dịch và giọng.
- `BgTrackKey = videoId + audioFormatId + sepModelRev`. Video nhiều audio track cho nền khác nhau. Server tính key này. Extension chỉ gửi `videoId`, kèm `audioTrackId` tuỳ chọn đọc từ player response. Server chọn format, tính `trackKey` và trả trong manifest.
- `ServerEndpoint{url, kind: local | private | public}`: extension phân loại một lần khi người dùng lưu URL.
  - Phân loại chạy trên `hostname` của WHATWG `URL`, sau khi cắt dấu chấm cuối. Vì vậy `http://0x7f.1` thành `127.0.0.1`. URL lưu lại là `origin` đã chuẩn hoá.
  - `local`: `127.0.0.0/8` và `localhost`.
  - `[::1]` bị từ chối kèm gợi ý dùng `http://127.0.0.1:<port>`, vì server mặc định chỉ nghe `127.0.0.1`.
  - `private`: RFC 1918, `100.64.0.0/10`, link-local `169.254.0.0/16`, IPv6 ULA `fc00::/7` (gồm dải Tailscale `fd7a:115c:a1e0::/48`), link-local `fe80::/10`, tên một nhãn không có dấu chấm (tên MagicDNS ngắn như `lap-330`, tên máy trong LAN), và tên có hậu tố `.ts.net`, `.local`, `.home.arpa`, `.lan`, `.internal`. Một tên một nhãn có thể được search domain giải ra IP công cộng. Kế hoạch vẫn coi nó là `private` và chấp nhận rủi ro này.
  - `public`: mọi đích khác. `public` bắt buộc dùng `https://`.
  - UI (nhắc HTTP dạng rõ, nội dung thông báo lỗi) và phần chẩn đoán chỉ đọc `kind`, không tự phân tích lại URL.
  - Cài đặt lưu `serverUrl: string | null`. `null` nghĩa là dùng hằng `DEFAULT_SERVER_URL` (v1: `http://127.0.0.1:8765`; port này do agent chọn, đổi được, không cần hỏi). Bản phát hành đổi hằng thì người chưa tự đặt URL theo URL mới, còn người tự đặt giữ URL của mình.
- `Principal{id, role: owner | user}` ở server: kết quả duy nhất của bước giải credential. v1 chỉ có token, và token cho `role: owner`. Endpoint chỉ đọc `Principal`, không bao giờ đọc thẳng loại credential.
- `PlaybackState{mode: off|subsOnly|dub, epoch, pausedBy: none|user|waitingForDub|ad, userRate, appliedRate}`.
  - Tua, đổi video hay đổi cài đặt đều tăng `epoch`. Clip mang epoch cũ bị bỏ.
  - Chỉ `pausedBy: waitingForDub` được tự chạy lại.
  - `appliedRate` là tốc độ extension tự đặt. Nhờ trường này, bản mới không cần marker `+0.001` của bản mẫu để nhận ra tốc độ tự đặt.

### Truy cập server

Một bộ luật dùng cho mọi chế độ: local, mạng riêng và internet. Chỉ danh sách Host khác nhau giữa các chế độ, và danh sách này đọc từ cấu hình, không có nhánh code riêng cho từng chế độ.

1. **Bearer token là lớp xác thực chính.** Header là `Authorization: Bearer <credential>`. v1 có một loại credential: token server tự sinh lần đầu khởi động, lưu trong thư mục dữ liệu và in ra log. Server đổi credential thành `Principal` tại một chỗ duy nhất. Sau này đăng nhập tài khoản gửi session qua cùng header, nên endpoint, header và shape response không đổi, chỉ thêm một loại credential. Mọi endpoint đều đòi credential, trừ `GET /v1/health`, preflight `OPTIONS`, và URL ký của đường phát C nếu chọn C.
2. **Kiểm Origin khi request có Origin.** Có Origin thì phải là `chrome-extension://<bất kỳ id>`, kể cả với `/v1/health` và `OPTIONS`. Server không ghim extension id, vì bản unpacked đổi id theo đường dẫn cài. Origin khác nhận 403 không có CORS. Request không có Origin (`curl`, extension có host permission) qua được bước này.
3. **CORS cho mọi Origin `chrome-extension://`.**
   - Preflight trả `Access-Control-Allow-Origin` (trả lại đúng Origin), `Allow-Headers: authorization, content-type`, `Allow-Methods` và `Max-Age: 7200`.
   - Mọi response cho Origin `chrome-extension://`, kể cả 401, 403 do Host, 404, 429 và 5xx, mang `Access-Control-Allow-Origin` và `Access-Control-Expose-Headers: X-Duration-S, Retry-After`. Thiếu Expose thì service worker không đọc được `X-Duration-S` và `Retry-After`. Thiếu CORS trên lỗi thì fetch ném `Failed to fetch`, và UI không phân biệt được "Token sai" với "Không kết nối được".
   - Endpoint nào thêm header mà extension cần đọc thì thêm tên header vào danh sách Expose trong cùng PR.
   - Nhờ CORS, extension không cần host permission cho server. Server không thêm cảnh báo quyền lúc cài, và đổi URL không hiện hộp thoại xin quyền.
   - Mỗi URL mới tốn một preflight, nên API gom việc poll về một URL. Nếu spike gọi server thấy preflight làm chậm rõ rệt khi server ở xa, phương án dự phòng là xin `optional_host_permissions` cho đúng origin server khi người dùng bấm "Lưu".
4. **Kiểm Host theo danh sách cho phép** (chống DNS rebinding).
   - Danh sách gồm `host:port` của từng URL trong `YD_PUBLIC_URLS`, cộng `127.0.0.1:<port>` và `localhost:<port>`. Hai Host loopback luôn có, kể cả khi bind `0.0.0.0`, vì Docker local cần chúng.
   - Địa chỉ bind không tự thêm gì vào danh sách.
   - Server không tự suy tên ngắn từ FQDN. Mỗi tên người dùng sẽ gõ, kể cả tên MagicDNS ngắn và tên máy trong LAN, phải có một URL riêng trong `YD_PUBLIC_URLS`. Installer ghi sẵn các tên này.
   - `<port>` là cổng trong header Host, tức cổng người dùng gõ. Với Docker, đó là cổng publish ở host.
   - Khi so Host, cả hai phía cắt dấu chấm cuối.
   - Lúc khởi động, server in danh sách Host cho phép ra log.
   - Sai Host thì trả 403 với body `{"error":"host_not_allowed","host":"<host:port>"}`, kèm CORS khi Origin là `chrome-extension://`. Extension chỉ đọc được lỗi này trên `GET /v1/health`, vì request có `Authorization` luôn qua preflight, và preflight bị 403 thì Chrome huỷ request. Vì vậy extension luôn gọi health trước để lấy lý do.
5. **Không có luật `Sec-Fetch-Site`.** HTTP tới đích không phải loopback không mang `Sec-Fetch-*`, và ở loopback extension không có host permission gửi `cross-site`. Origin cộng token đã phủ các ca luật đó nhắm tới.
6. **HTTP dạng rõ chỉ dùng trong mạng riêng.**
   - `http://` tới `local` và `private` được chấp nhận.
   - Với HTTP tới IP Tailscale hoặc `*.ts.net`, UI không nhắc gì, vì WireGuard đã mã hoá.
   - Với đích `private` khác qua HTTP, UI ghi "nếu không đi qua Tailscale, token đi qua mạng dạng rõ".
   - `http://` tới đích `public` bị từ chối với lời nhắn "Địa chỉ này không phải mạng riêng nên phải dùng HTTPS. Nếu server nằm trong mạng của bạn, hãy dùng IP hoặc tên MagicDNS".
   - Server công bố ra ngoài loopback (`YD_PUBLISHED=network`) thì log cảnh báo lúc khởi động.

### API server v1

API giống nhau ở mọi chế độ. Mọi request qua luật ở mục "Truy cập server". Đăng nhập tài khoản về sau chỉ thêm loại credential và có thể thêm endpoint đăng nhập riêng. Endpoint cũ không đổi shape.

| Endpoint | Ý nghĩa | PR |
|---|---|---|
| `OPTIONS *` | Preflight. Origin `chrome-extension://*` nhận `204` kèm CORS. Theo tài liệu, Chromium giới hạn `Max-Age` ở 2 giờ (chưa đo). Origin khác nhận `403`, không có header CORS. | Khung dự án (stub), API lõi server |
| `GET /v1/health` | `{version, state: loading|ready|error, ttsModel, sepModel|null, ytdlpVersion, authModes: ["token"]}`. Không cần token. Không trả token, đường dẫn hay dữ liệu người dùng. `authModes` cho extension biết server nhận loại credential nào. Sau này thêm `"account"` kèm `loginUrl` mà không đổi trường cũ. | Khung dự án (stub), API lõi server |
| `GET /v1/voices` | `[{id, name, region, gender}]` | API lõi server |
| `GET /v1/config`, `PUT /v1/config {cacheLimitBytes}` | Cấu hình. `PUT` đòi `role: owner`. Người dùng tài khoản về sau nhận `403`. | API lõi server (trần cache có hiệu lực ở PR trần cache) |
| `PUT /v1/sessions/{sid}/tts-queue` | Body `{epoch, playheadS, items:[{clipId, text, voice, dueS}]}`. Khai báo cả tập mong muốn, gọi lại nhiều lần vẫn an toàn. Server bỏ item không còn trong tập hoặc thuộc epoch cũ, rồi xếp theo `dueS`. Service worker chết thì gửi lại là đủ. Hàng đợi khoá theo `(principal.id, sid)`. | Hàng đợi TTS |
| `GET /v1/sessions/{sid}/tts-queue` | `{epoch, items:[{clipId, state: queued|running|ready|error, durationS?, error?}]}`. Đây là URL poll duy nhất cho tiến độ TTS, vì cache preflight tính theo URL. | Hàng đợi TTS |
| `GET /v1/clips/{clipId}` | `200 audio/ogg` (Opus) + `X-Duration-S`, hoặc `202` khi đang sinh, hoặc `404`. Extension chỉ gọi khi `state: ready`. | Hàng đợi TTS |
| `GET /v1/captions/{videoId}?lang=` | Nguồn phụ đề dự phòng qua yt-dlp. `200 Cue[]`, `404` khi không có track, `429` kèm `Retry-After` khi YouTube giới hạn. Kết quả cache trên đĩa. | Phụ đề qua server |
| `PUT /v1/bg/{videoId}` | Body `{playheadS, audioTrackId?}`. Extension chỉ gửi `videoId`. Server tự lấy audio, tính `trackKey` và trả `{trackKey}`. Bảo đảm job tách đang chạy, ưu tiên đoạn quanh playhead. Gọi lại khi tua. | Tách nền |
| `GET /v1/bg/{trackKey}/manifest` | `{segmentS: 30, durationS, ready:[i…], state, error?}`. `error` dùng mã cố định, ví dụ `source_blocked` khi YouTube chặn IP server, để UI hiện lý do cụ thể. | Tách nền |
| `GET /v1/bg/{trackKey}/seg/{i}` | Audio nền của một đoạn | Tách nền |
| `GET /v1/cache`, `DELETE /v1/cache/{key}` | Xem và xoá cache. `DELETE` đòi `role: owner`. | Trần cache |

Tiến độ lấy bằng polling mỗi ~1 s qua service worker, mỗi lượt gọi một URL (`GET tts-queue` và `manifest`). Server không giữ trạng thái gắn với kết nối, nên service worker dừng sau 30 s rảnh cũng không mất job. Spike gọi server có thể đổi sang WebSocket nếu polling không đủ.

Server bọc SDK `vieneu` trực tiếp, không chạy server `apps/openai_speech.py` có sẵn. Server có sẵn không xếp theo hạn phát, không huỷ theo epoch và không cache theo nội dung.

### Đường phát audio

Spike gọi server chọn một trong ba đường. Mặc định đề xuất là A.

- **A.** Service worker fetch rồi gửi base64 qua message, content script phát bằng WebAudio. Service worker gọi được mọi loại URL server đã thử: loopback, IP LAN, IP Tailscale, tên MagicDNS và HTTPS. Spike đo độ trễ và chi phí base64 cho đoạn nền 30 s.
- **B.** Iframe trang extension (`web_accessible_resources`) fetch thẳng server và phát, đồng bộ với content script qua postMessage. Iframe nhúng trong trang HTTPS không gọi được `http://<tên máy>`, nên nếu chọn B thì server mạng riêng phải dùng IP hoặc HTTPS.
- **C.** `<audio src>` đặt trong iframe extension. Phần tử `<audio>` không gửi được header `Authorization` và không mang Origin. Với `http://<tên máy>` thì lỗi giống B. Đặt `<audio>` trong trang YouTube thì bị Local Network Access chặn. Nếu chọn C, ngoại lệ duy nhất cho Bearer là `GET /v1/clips/{id}` và `GET /v1/bg/.../seg/{i}` kèm `?exp=&sig=`. Server cấp `sig = HMAC(serverSecret, principal.id | path | exp)`, hết hạn sau 10 phút, và trả trong `GET tts-queue` và `manifest` dưới trường `url`.

## Quyết định sản phẩm

- **Nguồn audio nằm ở server**, lấy bằng yt-dlp. Extension không tự lấy được audio từ player response, vì format audio đi qua SABR và không có URL.
  - yt-dlp ghim phiên bản và có lệnh cập nhật riêng.
  - Tải audio bằng yt-dlp trái điều khoản YouTube. Chủ dự án cần chấp nhận việc này (câu hỏi "yt-dlp").
  - Server ở máy thuê có thể bị YouTube chặn IP datacenter. v1 không giải rủi ro này. Thiết kế không chặn hướng giải sau này: cache theo `videoId` dùng chung cho mọi người dùng, và nguồn audio là một interface bên trong server, đổi được mà không đổi API.
- **Phụ đề có hai nguồn**: trong trang trước, server yt-dlp dự phòng. Spike phụ đề quyết định làm hay không, theo ngưỡng ở câu hỏi "Ngưỡng của spike phụ đề". Chromium tự động không lấy được phụ đề YouTube thật, nên lệnh verify tự động dùng trang fixture. YouTube thật kiểm bằng profile có giao diện trên máy người dùng.
- **TTS và tách nền có thể tranh CPU.** Chính sách mặc định đề xuất: server ưu tiên TTS, chỉ tách nền khi hàng đợi TTS rỗng. Spike model đo hai chính sách rồi chọn. Không giả định Mac nhanh hơn về TTS. Mac vẫn cài native.
- **Model TTS**: ứng viên là v3 Turbo, v3 Nano, 0.3B và 0.5B. Giấy phép ghi theo từng artifact: bản GGUF q4 của 0.3B là cc-by-nc-4.0, các bản còn lại là apache-2.0.
- **Câu cũ bị chặn bằng `epoch` ở client.** Huỷ việc ở server chỉ để tiết kiệm CPU.
- **Khớp nhịp** theo công thức bản mẫu: khi A > V, `cVideo = 2V/(V+A)` và `cAudio = 2A/(V+A)`, clamp video 0,75–1,25 và giọng 0,9–1,5, rồi nhân với tốc độ người xem. Giới hạn tuyệt đối chờ câu hỏi "Giới hạn khớp nhịp".
- **Phím tắt**: Alt+D là phím vào thanh địa chỉ trên Chrome và Edge. Trên Chromium 160 Linux, Alt+D bị bỏ khi đăng ký. Windows, Mac và Edge chưa thử. Chủ dự án chọn phím (câu hỏi "Phím tắt").
- **Server chưa chạy hoặc đang nạp model**: "Chỉ phụ đề" chạy không cần server, vì dịch chạy trong extension. Chế độ lồng tiếng báo "server chưa chạy" hoặc "đang nạp model". Server local thì kèm lệnh khởi động. Server ở máy khác thì kèm URL đang dùng và lý do: không kết nối được, sai token, hoặc HTTP bị từ chối. Agent chọn cách này, đảo lại được.
- **Quảng cáo**: dừng giọng và nền khi player có `.ad-showing`.
- **Chuyển video SPA và Shorts** cần xử lý riêng. Shorts có PR riêng.
- **Lỗi luôn hiện cho người dùng.** Extension không phát đoạn im lặng thay cho câu lỗi.
- **Dịch**: mặc định gọi `translate.googleapis.com/translate_a/single?client=gtx`, không cần key, không có SLA. Nếu spike dịch thấy 429 thường xuyên, phương án dự phòng là Cloud Translation Basic (cần key và billing). Khi dịch lỗi, extension hiện thông báo trên player kèm lý do, ví dụ "Google tạm giới hạn (429), thử lại sau 30 giây" hoặc "AI: HTTP 401, key sai". Extension tự backoff.
- **WSL**: Chrome trên Windows gọi server trong WSL2 qua localhost forwarding. Docker trên Windows cần `-p 127.0.0.1:port:port`. Spike cài kiểm.
- **Gỡ cài đặt**: server đặt `HF_HOME` trỏ vào thư mục dự án.
- **Verify** dùng Chromium của Playwright. Edge kiểm tay.
- **Bỏ âm nền là lật dòng 11 của `decisions.md`.** Nếu spike nguồn audio khuyến nghị bỏ, báo cáo phải kèm bằng chứng (tỉ lệ lỗi yt-dlp từ IP nhà, hoặc thời gian tách đo ở spike model). Chủ dự án phải đồng ý sửa `decisions.md` trước khi PR tách nền và PR phát nhạc nền bị gỡ khỏi kế hoạch.
- **Server chọn được lật một phần dòng 4 của `decisions.md`** ("server local trên máy mỗi người dùng"). Kế hoạch theo ý mới. `decisions.md` cần sửa cho khớp (câu hỏi "Sửa decisions.md dòng 4").
- **Để sau, thiết kế không được chặn:**
  - Ai được dùng server host và hạn mức: thêm role và hạn mức tại `Principal`. Hàng đợi TTS đã khoá theo `(principal.id, sid)` từ v1.
  - Đăng nhập tài khoản: chỉ thêm một loại credential. `/v1/health` đã trả `authModes` để extension biết lúc nào hiện nút đăng nhập.
  - Chọn máy thuê: không ảnh hưởng API.
  - Đổi URL mặc định sang server host: đổi hằng `DEFAULT_SERVER_URL`.

## PR theo thứ tự merge

- PR khung dự án tách nhánh từ `main`. Mọi PR khác chờ nó.
- Spike nguồn audio, spike model và spike dịch chỉ cần cấu trúc thư mục của khung dự án. Spike phụ đề, spike gọi server và spike đồng bộ cần harness extension. Sáu spike này chạy song song được.
- Spike cài chờ spike model, vì dung lượng tải và cài phụ thuộc tổ hợp model được chọn.
- Nếu spike phụ đề cho kết quả dưới ngưỡng, dừng mọi PR tính năng.
- Mọi PR extension gọi server đều chờ PR ghép cặp server, vì chỉ PR đó gắn Bearer.
- PR ghi "chờ duyệt" đổi tương tác người dùng, nên chờ chủ dự án duyệt trước khi merge.

| # | PR | Tiêu đề commit | Phụ thuộc |
|---|---|---|---|
| 1 | Khung dự án | `chore(repo): khung extension + server + skill verify` | — |
| 2 | Spike nguồn audio | `docs(spike): độ bền nguồn audio yt-dlp` | Khung dự án |
| 3 | Spike phụ đề | `docs(spike): phụ đề trước playhead` | Khung dự án |
| 4 | Spike model TTS và tách nền | `docs(spike): model TTS và tách nền trên máy đích` | Khung dự án |
| 5 | Spike gọi server từ extension | `docs(spike): MV3 gọi server local và từ xa, vòng đời, phím tắt` | Khung dự án |
| 6 | Spike đồng bộ phát | `docs(spike): đồng bộ ba luồng bằng audio giả` | Khung dự án |
| 7 | Spike dịch theo batch | `docs(spike): dịch theo batch` | Khung dự án |
| 8 | Spike cài và gỡ | `docs(spike): cài, gỡ, dung lượng` | Khung dự án, Spike model TTS và tách nền |
| 9 | API lõi server | `feat(server): API lõi, xác thực truy cập, thư mục dữ liệu` | Khung dự án, Spike model TTS và tách nền, Spike gọi server từ extension, Spike cài và gỡ |
| 10 | Ghép cặp server | `feat(extension): chọn server và ghép cặp trong trang cài đặt` (chờ duyệt) | API lõi server |
| 11 | Hàng đợi TTS | `feat(server): hàng đợi TTS theo hạn và cache theo nội dung` | API lõi server, Spike model TTS và tách nền |
| 12 | Phụ đề qua server | `feat(server): nguồn phụ đề dự phòng qua yt-dlp` | API lõi server, Spike nguồn audio, Spike phụ đề |
| 13 | Lấy phụ đề | `feat(extension): lấy phụ đề và gộp câu` | Khung dự án, Spike phụ đề, Ghép cặp server, Phụ đề qua server |
| 14 | Provider dịch | `feat(extension): provider dịch` (chờ duyệt) | Lấy phụ đề, Spike dịch theo batch |
| 15 | Chế độ chỉ phụ đề | `feat(extension): chế độ chỉ phụ đề, nút player, phím tắt` (chờ duyệt) | Ghép cặp server, Provider dịch, Spike gọi server từ extension, câu hỏi Phím tắt |
| 16 | Scheduler lồng tiếng | `feat(extension): scheduler phát lồng tiếng` (chờ duyệt) | Hàng đợi TTS, Chế độ chỉ phụ đề, Spike đồng bộ phát |
| 17 | Khớp nhịp | `feat(extension): khớp nhịp` (chờ duyệt) | Scheduler lồng tiếng, câu hỏi Giới hạn khớp nhịp |
| 18 | Tách nền | `feat(server): lấy nguồn audio, tách nền, cache nền theo đoạn` | Hàng đợi TTS, Spike nguồn audio, Spike model TTS và tách nền |
| 19 | Phát nhạc nền | `feat(extension): chuyển sang nhạc nền` (chờ duyệt) | Scheduler lồng tiếng, Tách nền, Spike đồng bộ phát |
| 20 | Trần cache | `feat(server): trần dung lượng cache và xoá LRU` | Hàng đợi TTS, Tách nền |
| 21 | Shorts | `feat(extension): hỗ trợ Shorts` (chờ duyệt) | Scheduler lồng tiếng, Spike phụ đề |
| 22 | Installer | `feat(install): cài/gỡ một lệnh + Docker CPU` | Hàng đợi TTS, Tách nền, Spike cài và gỡ |

### File mỗi PR được sửa

| PR | Được sửa |
|---|---|
| Khung dự án | toàn repo |
| Mỗi spike | `spikes/<tên-spike>/**` (code thử, không ship) và `docs/spikes/<tên-spike>.md` (báo cáo). Tên thư mục ghi ở mục của từng spike. |
| Spike phụ đề, thêm | `extension/test/fixtures/captions/**`, `.agents/skills/verify/fixtures/**`: thay fixture phụ đề bằng response ghi từ trình duyệt thật |
| PR server: API lõi server, Hàng đợi TTS, Phụ đề qua server, Tách nền, Trần cache | `server/**` |
| PR extension: Ghép cặp server, Lấy phụ đề, Provider dịch, Chế độ chỉ phụ đề, Scheduler lồng tiếng, Khớp nhịp, Phát nhạc nền, Shorts | `extension/**` |
| Ghép cặp server, thêm | `.agents/skills/verify/features/popup-health.md` của khung dự án: đổi sang kịch bản ghép cặp |
| Lấy phụ đề, thêm | `extension/test/fixtures/captions/**`, `.agents/skills/verify/fixtures/**` |
| Installer | `install/**`, `README.md` |
| Mọi PR tính năng | thêm `.agents/skills/verify/features/<tính-năng>.md` cho tính năng của mình |

### Tiêu chí xong

Một PR tính năng chỉ xong khi đủ ba ô. Ô nào không áp dụng thì ghi N/A kèm lý do.

- **unit**: test hành vi trong CI.
- **live**: chạy kịch bản bằng skill `verify`, có điều kiện đạt. Chạy trên trang fixture trong CI. Tính năng dính tới YouTube thật thêm một lượt bằng profile có giao diện trên máy người dùng. CI chạy server với TTS giả (`YD_TTS=fake`, PR API lõi server làm) và không tải model. Ô live và perf cần model thật thì chạy trên máy người dùng.
- **perf**: chỉ số, cách đo, baseline, và ngưỡng tính là fail.

Spike xong khi báo cáo có đủ số đo và khuyến nghị nêu ở mục "Xong khi" của spike đó.

Trong ô perf, "baseline của spike model" là số spike model đo cho đúng model và đúng máy đó. Ngưỡng ghi "đề xuất" là số đặt khi chưa có baseline, và PR đó lập baseline đầu tiên.

### Khung dự án

Nội dung và tiêu chí xong ở [`tasks/project-scaffold.md`](tasks/project-scaffold.md).

### Spike nguồn audio

Thư mục `spikes/audio-source/`, báo cáo `docs/spikes/audio-source.md`.

- **Làm**: 20 video (gồm 1 video tự đăng 10 phút có 2 audio track), chạy từ máy nhà của chủ dự án. Có và không Deno, không cookie. Kịch bản bật ở phút 6 rồi tua về phút 2. tabCapture chỉ làm đối chứng.
- **Xong khi**: bảng 20 dòng ghi thành công hay lỗi, lý do (403, 429, bot-check), giây đến khi có đủ file, đúng track không, offset so với hình (ms). Số request liên tiếp trước khi gặp 429. Khuyến nghị: nền v1 có, chỉ khi xem lại, hay bỏ. Nếu "bỏ", báo cáo ghi rõ là đề xuất lật dòng 11 của `decisions.md` kèm bằng chứng.

### Spike phụ đề

Thư mục `spikes/captions/`, báo cáo `docs/spikes/captions.md`. Spike này quyết định làm hay không.

- **Làm**: 15 video kênh khác (manual, ASR, nhiều ngôn ngữ, có `vi`, không phụ đề, Shorts) trên Chrome và Edge thật, đăng nhập và không đăng nhập. Hai nguồn: trong trang (chặn response timedtext của player, đọc player response) và server yt-dlp. Thử `tlang=vi`. SPA 5 video liên tiếp. Prototype gộp cue ASR. Kiểm ba giả thuyết vì sao timedtext trả 0 byte khi chạy tự động: headless bị nhận diện, IP bị chặn, hay dạng request. Thay fixture của khung dự án bằng response ghi từ trình duyệt thật.
- **Xong khi**: mỗi video × nguồn có một nhãn: đọc được, không có track, hoặc có track nhưng lỗi (0 byte, 403, 429). Có cue của phút kế tiếp trước khi phát tới không. Lệch timestamp sau tua (ms). Số cue có chữ và số segment sau gộp (baseline gộp: track ASR TED 20 phút có 584 cue có chữ, trung vị 3,52 s). Thời gian tới cue đầu tiên của từng nguồn, p50 và p95. Quyết định làm hay không theo ngưỡng ở câu hỏi "Ngưỡng của spike phụ đề".

### Spike model TTS và tách nền

Thư mục `spikes/tts-models/`, báo cáo `docs/spikes/tts-models.md`. Cần danh sách máy thật (câu hỏi "Máy đo").

- **Làm**: máy CPU yếu nhất và Mac đích. TTS: v3 Turbo fp32 và int8, v3 Nano, 0.3B, 0.5B, ghi giấy phép từng artifact. Tách: Demucs CPU, MDX-Net ONNX, demucs-mlx trên Mac. Chạy riêng, rồi chạy cùng nhau trong lúc Chrome phát 1080p, với hai chính sách: ưu tiên TTS tuyệt đối, và song song có giới hạn luồng. 30 câu thật và 1 file 10 phút. Áp skill `benchmark-checklist`.
- **Xong khi**: mỗi tổ hợp có giây nạp, TTFA p50 và p95, RTF, RAM đỉnh, số lần và tổng giây video phải dừng trên đoạn thoại dày (mô phỏng lịch phát), giây đến đoạn nền đầu tiên, giây tách hết file, nhận xét nghe thử. Chọn model cho từng loại máy và chính sách ưu tiên CPU.
  - Đặt ngưỡng `maxTtfaIncrease`: mức tăng TTFA p95 cho phép khi tách nền chạy cùng TTS so với TTS chạy riêng. Lấy bằng mức tăng lớn nhất mà số lần dừng mô phỏng trên đoạn thoại dày vẫn bằng 0 với chính sách đã chọn. Nếu không suy ra được, dùng 25% (đề xuất, chưa có số đo nào đứng sau).
  - Các số này là baseline cho perf của API lõi server, Hàng đợi TTS, Scheduler lồng tiếng và Tách nền.

### Spike gọi server từ extension

Thư mục `spikes/server-access/`, báo cáo `docs/spikes/server-access.md`.

- **Làm**: extension unpacked trên Chrome và Edge gọi server thử.
  - Kiểm Local Network Access. Ghi header Host, Origin, `Sec-Fetch-Site` mà server nhận theo từng ngữ cảnh gọi (service worker, iframe, content script, trang) và từng method. Kiểm token.
  - Service worker chết rồi sống lại giữa job hơn 60 s.
  - Ba đường phát A, B, C với clip 200 KB và đoạn nền 30 s.
  - Alt+D và các phím thay thế trên Windows, Linux, Mac.
  - Ma trận đích server, với server chạy trên một máy thứ hai thật: (1) `127.0.0.1`; (2) IP LAN qua HTTP; (3) Tailscale qua HTTP, cả IP 100.x lẫn tên MagicDNS; (4) Tailscale HTTPS qua `tailscale serve`, ghi Host header mà server nhận sau proxy; (5) tên miền HTTPS sau reverse proxy.
  - Mỗi đích chạy 4 biến thể manifest: không host permission; `host_permissions` chỉ cho loopback; `optional_host_permissions` đã cấp bằng nút "Lưu" trên trang cài đặt; `optional_host_permissions` chưa cấp. Server bật CORS cho `chrome-extension://*`.
  - Tái dùng harness ở `docs/archive/prototypes/server-reachability/` (chỉ có ở máy local), thêm Chrome bản thương hiệu và Edge chạy có giao diện.
- **Xong khi**:
  - Bảng trình duyệt × phiên bản × hệ điều hành × ngữ cảnh: có hỏi quyền không, header nào có mặt, lỗi gì, độ trễ phát (ms).
  - Job tiếp tục đúng sau khi service worker khởi động lại, 3/3 lần.
  - Chọn một đường phát.
  - Bảng phím: phím nào được gán, phím nào bị bỏ (`shortcut ""`).
  - Bảng đích × biến thể × ngữ cảnh với các cột: Local Network Access có hỏi không, CORS và preflight (số `OPTIONS` trên mỗi request), mixed content có bị chặn không, Origin và `Sec-Fetch-Site` nhận được, hộp thoại xin quyền có hiện không, service worker đọc được `X-Duration-S`, `Retry-After` của 429 và mã 401 (không phải `Failed to fetch`) hay không với server trả CORS và Expose như API lõi server. Mỗi đích ghi thêm độ trễ phát p50 và p95 của đường A và B, và chi phí preflight (ms) trên mỗi URL clip mới.
  - Hai kết luận ghi rõ: (a) giữ "CORS, không host permission" hay chuyển sang `optional_host_permissions`; (b) đường phát nào chạy được với cả 5 đích.
  - Kết quả nào trái với phép đo trước ở [`archive/plan-before-cleanup.md`](archive/plan-before-cleanup.md) (mục "Bằng chứng đã chạy") thì ghi rõ khác ở đâu.

### Spike đồng bộ phát

Thư mục `spikes/playback-sync/`, báo cáo `docs/spikes/playback-sync.md`.

- **Làm**: prototype Scheduler với audio giả biết trước độ dài, response cố ý về trễ. Tua liên tục, pause khi đang chờ, 1,5×, đổi chất lượng, quảng cáo giữa video, SPA.
- **Xong khi**: câu cũ bị phát = 0. Tự chạy lại sau khi người dùng pause = 0. Lệch hình–giọng và hình–nền p95 (ms) trước và sau khi đổi tốc độ. Tốc độ và âm lượng trả về đúng khi tắt. Chốt state machine (`pausedBy`, `epoch`). Các số lệch là baseline cho perf của Scheduler lồng tiếng và Phát nhạc nền.

### Spike dịch theo batch

Thư mục `spikes/batch-translation/`, báo cáo `docs/spikes/batch-translation.md`.

- **Làm**: transcript thật 20 phút (~300 segment). gtx với batch 1, 10, 50, 100 dòng nối bằng `\n`. Một API kiểu OpenAI với JSON schema có id.
- **Xong khi**: số request trước khi gặp 429. Độ trễ p50 và p95 mỗi batch. Số segment thiếu, trùng, sai thứ tự (mục tiêu 0 khi có kiểm id). Cỡ batch, chính sách backoff, mẫu thông báo lỗi. Các số này là baseline cho perf của Provider dịch.

### Spike cài và gỡ

Thư mục `spikes/install/`, báo cáo `docs/spikes/install.md`.

- **Làm**: cài sạch trên macOS ARM, Windows, WSL, Linux, Docker CPU. `HF_HOME` và cache về thư mục dự án. Gỡ rồi kiểm tra file sót. WSL forwarding và Docker gọi được từ trình duyệt Windows. WSL khi Tailscale cài trên Windows: không có lệnh `tailscale` trong WSL, chỉ có `/mnt/c/Program Files/Tailscale/tailscale.exe`. Ghi lệnh nào đọc được IP và tên MagicDNS.
- **Xong khi**: dung lượng tải và trên đĩa theo tổ hợp model của spike model. Phút cài. Sau khi gỡ, diff danh sách file ngoài thư mục dự án rỗng, `~/.cache/huggingface` không đổi.

### API lõi server

**Thay đổi**:

- Cấu hình:
  - `YD_BIND`, mặc định `127.0.0.1`. Có thể đặt IP LAN, IP Tailscale hoặc `0.0.0.0`. Image Docker đặt `YD_BIND=0.0.0.0`.
  - `YD_PUBLIC_URLS` liệt kê các URL người dùng sẽ gõ: IP, tên MagicDNS, tên miền sau `tailscale serve` hoặc reverse proxy. Danh sách Host cho phép lấy từ đây theo luật 4 ở mục "Truy cập server". `YD_BIND` không đóng góp gì: bind `0.0.0.0` mà không đặt `YD_PUBLIC_URLS` thì chỉ Host loopback được nhận.
  - `YD_PUBLISHED=loopback|network` quyết định cảnh báo "đang mở cho máy khác, token là lớp bảo vệ duy nhất". Khi không đặt, `YD_PUBLISHED` suy từ bind: bind loopback thì `loopback`, còn lại thì `network`. Installer đặt `YD_PUBLISHED=loopback` khi Docker chỉ publish `-p 127.0.0.1:`.
  - `YD_TTS=fake` thay model bằng TTS giả để CI chạy.
- Một middleware cài luật ở mục "Truy cập server" cho mọi chế độ. CORS là một ASGI wrapper bọc ngoài cả app, không phải middleware khai báo trong app. Lý do: `ServerErrorMiddleware` của Starlette nằm ngoài mọi middleware của app, nên exception không bắt được sẽ thành 500 không có CORS.
- Token sinh lần đầu khởi động, lưu trong thư mục dữ liệu và in ra log. Các lần khởi động sau đọc lại token cũ.
- Nạp model TTS mà spike model chọn lúc khởi động, trong nền. `/v1/health` trả `loading` rồi `ready` hoặc `error`, kèm `authModes: ["token"]`.
- Endpoint: `/v1/health`, `/v1/voices` (đọc từ model đã nạp), `/v1/config` (`PUT` đòi `role: owner`).
- Thư mục dữ liệu theo hệ điều hành.
- `/v1/health` giữ các trường của stub trong khung dự án, chỉ thêm `authModes`, nên feature `popup-health` không đổi hành vi.

**Kết quả nhìn thấy**: `curl` không token vẫn đọc được `/v1/health`. `curl` có token nhận danh sách giọng, qua `127.0.0.1` lẫn qua IP LAN khi `YD_BIND=0.0.0.0` và `YD_PUBLIC_URLS` chứa `http://<IP LAN>:<port>`. Thiếu `YD_PUBLIC_URLS` thì qua IP LAN nhận 403 `host_not_allowed`. Mọi endpoint khác thiếu token bị từ chối.

**Unit** (model thay bằng fake ở ranh giới SDK):

- Token:
  - `/v1/voices` thiếu token → 401. Sai token → 401.
  - `GET /v1/health` không token → 200.
  - Token v1 giải ra `role: owner`. Một principal giả `role: user` gọi `PUT /v1/config` → 403.
  - Khởi động lần hai giữ nguyên token của lần đầu.
- Origin:
  - `/v1/health` với Origin `https://www.youtube.com` → 403. Origin `https://www.youtube.com` → 403 không có CORS.
  - Origin `http://127.0.0.1:<port khác>` + token đúng → 403.
  - Origin `chrome-extension://aaaa…` và `chrome-extension://bbbb…` (hai id bất kỳ) + token đúng → 200, response có `Access-Control-Allow-Origin` trả lại đúng Origin. Cùng Origin đó thiếu token → 401.
  - Không có Origin + token đúng → 200 (mô phỏng extension có host permission và `curl`).
  - Origin `chrome-extension://…` + `Sec-Fetch-Site: cross-site` + token đúng → 200.
  - `OPTIONS` từ `chrome-extension://…` → 204 kèm CORS. `OPTIONS` từ `https://www.youtube.com` → 403, không có CORS.
- CORS trên mọi response cho `chrome-extension://`:
  - Token đúng → 200 có `Access-Control-Expose-Headers` chứa `X-Duration-S` và `Retry-After`.
  - Thiếu token → 401 vẫn có `Access-Control-Allow-Origin` và Expose.
  - Host lạ → 403 vẫn có CORS.
  - Một route giả trả 429 → có CORS và `Retry-After`.
  - Một route giả ném exception → 500 vẫn có CORS.
- Host:
  - Host lạ (ví dụ `evil.test:<port>`) → 403.
  - `YD_BIND=0.0.0.0` và `YD_PUBLIC_URLS=https://dub.example.com`: Host `dub.example.com` → 200, Host `127.0.0.1:<port>` → 200, Host `other.example.com` → 403.
  - Host `dub.example.com.` (có dấu chấm cuối) khớp `YD_PUBLIC_URLS=https://dub.example.com`.
  - `YD_BIND=0.0.0.0` không kèm `YD_PUBLIC_URLS`: Host `127.0.0.1:<port>` → 200. Host `10.0.0.20:<port>` → 403 với body `host_not_allowed`, có CORS khi Origin là `chrome-extension://`.
  - `YD_PUBLIC_URLS=http://100.64.0.10:<port>,http://myhost.tailnet-example.ts.net:<port>,http://myhost:<port>`: cả ba Host → 200. Host `lap-330:<port>` → 403.
  - Chỉ có FQDN `http://myhost.tailnet-example.ts.net:<port>` trong danh sách thì Host `myhost:<port>` → 403, tức server không tự suy tên ngắn.
  - Log khởi động có dòng liệt kê đúng các Host cho phép.
- Cảnh báo: `YD_BIND=0.0.0.0` + `YD_PUBLISHED=loopback` → không log cảnh báo. `YD_BIND=0.0.0.0` không đặt `YD_PUBLISHED` → có cảnh báo. `YD_BIND=127.0.0.1` → không cảnh báo.
- Nạp model: fake nạp chậm thì `/v1/health` trả `loading` trước, `ready` sau. Fake nạp lỗi → `error`.

**Live** (bằng HTTP, không cần popup): skill `verify` khởi động server, chạy `curl` với từng tổ hợp header ở trên và kiểm mã trả về.

- Với `YD_BIND` mặc định, `ss -ltnp` (hoặc `lsof -iTCP -sTCP:LISTEN` trên Mac) chỉ thấy `127.0.0.1:<port>`.
- Chạy lại với `YD_BIND=0.0.0.0` và `YD_PUBLIC_URLS` chứa IP LAN của máy: `curl` có token qua IP LAN → 200, `curl` với Host không có trong danh sách → 403, log có dòng cảnh báo bind ra ngoài.
- `curl -H 'Origin: chrome-extension://x'` không token → 401, và output `-i` có `access-control-allow-origin` cùng `access-control-expose-headers`. `curl` chỉ kiểm header có mặt. Việc extension đọc được header thì PR ghép cặp server và PR hàng đợi TTS kiểm trong trình duyệt.
- Số giọng `/v1/voices` trả bằng số giọng mà SDK `vieneu` liệt kê cho model đã nạp, gọi trực tiếp trong cùng môi trường Python. Tên hàm liệt kê giọng của SDK chưa kiểm. Không so với số thư mục trên Hugging Face: 25 thư mục `gguf/voices/` của Turbo không có bản tương ứng trong `onnx/`, `onnx_int8/`.

**Perf**: thời gian từ lúc chạy process tới khi `/v1/health` trả `state: loading` ≤ 2 s, đo bằng script `verify` trên máy CPU của spike model. Thời gian tới `state: ready` với model thật ≤ giây nạp của spike model + 20%. Fail nếu vượt một trong hai. Middleware xác thực không nằm trên đường nóng nên chưa đặt ngưỡng riêng.

**Chưa chốt** (review cuối của kế hoạch, chi tiết ở [`archive/plan-review.md`](archive/plan-review.md)). Chọn cách sửa và thêm ca unit trong PR này:

- Chrome bỏ cổng mặc định khỏi header Host. Với `YD_PUBLIC_URLS=https://dub.example.com`, luật 4 hiểu mục là `dub.example.com:443`, nên Host `dub.example.com` bị 403. Đề xuất: Host không có cổng nghĩa là cổng mặc định của scheme.
- IPv6 trong ngoặc: mục từ `http://[fd7a:115c:a1e0::10]:<port>` phải khớp Host `[fd7a:115c:a1e0::10]:<port>`.
- Chrome gửi Host bằng chữ thường, còn `YD_PUBLIC_URLS` có thể có chữ hoa (`LAP-330`). Đề xuất: so Host không phân biệt hoa thường.

### Ghép cặp server

**Thay đổi**: mục "Server" trong trang cài đặt và một popup tối thiểu.

- Ô URL server thay cho ô port, mặc định `DEFAULT_SERVER_URL` (local), kèm nút "Dùng mặc định" để đưa `serverUrl` về `null`. Ô token, nút "Kiểm tra", trạng thái server.
- Khi lưu, URL được phân loại thành `ServerEndpoint`. `public` + `http://` bị từ chối với lời nhắn ở luật 6 của mục "Truy cập server". `private` + `http://` thì lưu được. Nếu đích không phải IP Tailscale hay `*.ts.net` thì kèm dòng nhắc token có thể đi qua mạng dạng rõ.
- "Kiểm tra" gọi `/v1/health` không token (server có trả lời không, model đã `ready` chưa, `authModes` là gì), rồi gọi `/v1/voices` có token (token có đúng không). Health trả 403 với `error: host_not_allowed` thì dừng ở đó và hiện "Server đang chạy nhưng không nhận tên `<host>`. Thêm `<URL>` vào `YD_PUBLIC_URLS` của server, hoặc dùng URL mà installer đã in ra." Không gọi tiếp `/v1/voices`, vì request có token sẽ chỉ ra `Failed to fetch`.
- Service worker là nơi duy nhất gọi server. Nó gắn Bearer vào mọi request trừ `/v1/health`, và không bao giờ gửi token tới URL khác URL đã lưu.
- Đổi feature `popup-health` của khung dự án thành kịch bản ghép cặp.

**Kết quả nhìn thấy**: dán URL và token server in ra, popup hiện "Server: OK", số giọng và loại server (máy này, mạng riêng, internet).

**Unit**:

- Token và URL lưu trong `chrome.storage.local`.
- Mọi fetch tới server từ service worker có header `Authorization`, trừ `/v1/health`.
- Server trả 401 thì UI hiện "Token sai, ghép cặp lại". Fetch ném lỗi mạng (`TypeError`) thì UI hiện "Không kết nối được", không bao giờ hiện "Token sai".
- Khi lưu, token được cắt khoảng trắng hai đầu. Token còn ký tự ngoài ASCII in được (ZWSP, ngoặc cong, `…`) thì trang cài đặt từ chối với "Token có ký tự lạ, hãy dán lại", vì `fetch` ném `TypeError` trước khi gửi và UI sẽ báo nhầm "Không kết nối được".
- Server không trả lời thì UI hiện "Không kết nối được tới <URL>". Riêng `kind: local` thì kèm lệnh khởi động.
- Health trả 403 `host_not_allowed` thì UI hiện thông báo "không nhận tên" kèm host, không hiện "Không kết nối được" hay "Token sai", và không gọi `/v1/voices`.
- Phân loại URL:
  - `http://127.0.0.1:8765` và `http://0x7f.1:8765` → local.
  - `http://192.168.1.5:8765`, `http://100.64.0.10:8765`, `http://myhost.tailnet-example.ts.net:8765`, `https://myhost.tailnet-example.ts.net`, `http://lap-330:8765`, `http://myhost:8765`, `http://nas.home.arpa:8765`, `http://nas.lan:8765`, `http://box.internal:8765`, `http://[fd00::5]:8765`, `http://[fe80::1]:8765`, `http://169.254.10.20:8765` → private.
  - `http://myhost.tailnet-example.ts.net.:8765` → private, URL lưu không còn dấu chấm cuối.
  - `https://dub.example.com` → public.
  - `http://dub.example.com`, `http://8.8.8.8`, `http://172.32.0.1:8765` và `http://[2001:db8::1]:8765` → bị từ chối.
  - `http://[::1]:8765` → bị từ chối với gợi ý `127.0.0.1`.
  - Thêm đủ 26 ca trong `docs/archive/prototypes/cors-url-docker-checks/classify.out` (chỉ có ở máy local).
- `serverUrl: null` thì dùng hằng mặc định. Đổi hằng thì URL dùng đổi theo, còn `serverUrl` đã đặt thì giữ nguyên.
- Đổi URL thì request kế tiếp gửi tới URL mới, token không bị gửi tới URL cũ.

**Live**:

- Skill `verify` chạy server của API lõi server, mở trang cài đặt, nhập token. Popup hiện "Server: OK" và số giọng bằng số `/v1/voices`. Nhập token sai thì hiện thông báo sai token. Ảnh chụp lưu vào `verify-evidence/`.
- Chạy lại với server ở `YD_BIND=0.0.0.0` và `YD_PUBLIC_URLS=http://<IP LAN>:<port>`, trang cài đặt trỏ tới IP LAN của máy chạy verify (`--server-url`). Popup hiện "Server: OK" với loại "mạng riêng". Log server cho thấy mọi request có Origin `chrome-extension://` và không request nào bị 403.
- Trỏ trang cài đặt tới tên máy một nhãn của máy chạy verify (`--server-url http://$(hostname):<port>`, server với `YD_BIND=0.0.0.0` và `YD_PUBLIC_URLS` chứa tên đó). Trang cài đặt lưu được, popup hiện "Server: OK" với loại "mạng riêng". Ca này kiểm phía extension. Việc installer có ghi tên ngắn vào `YD_PUBLIC_URLS` hay không thì live của PR installer kiểm.
- Cùng server đó nhưng `YD_PUBLIC_URLS` chỉ có IP LAN, trang cài đặt trỏ tới `http://$(hostname):<port>`: popup hiện thông báo "không nhận tên" kèm host, không hiện "Không kết nối được".
- Với token sai, popup hiện "Token sai" chứ không phải "Không kết nối được". Tắt server thì hiện "Không kết nối được tới <URL>".
- Nhập `http://example.com` thì trang cài đặt từ chối và không gửi request nào.
- Manifest không có host permission cho server, và không hộp thoại xin quyền nào hiện ra.

**Perf**: N/A. Ghép cặp là thao tác một lần, không nằm trên đường phát.

**Chưa chốt** (review cuối, cũng áp cho PR lấy phụ đề và PR chế độ chỉ phụ đề). Luật 4 hứa extension gọi health trước để lấy lý do 403, nhưng mới chỉ nút "Kiểm tra" làm việc này. Người dùng lưu URL mà không bấm "Kiểm tra" sẽ thấy "Không kết nối được" thay cho "không nhận tên". Đề xuất: khi một request có token ném `TypeError`, service worker gọi `/v1/health` một lần để phân loại lỗi, kèm một ca unit. Chọn đề xuất này thì sửa ca unit "Fetch ném lỗi mạng (`TypeError`) thì UI hiện 'Không kết nối được'" cho khớp.

### Hàng đợi TTS

**Thay đổi**: dùng model mà API lõi server đã nạp. `PUT tts-queue` khai báo tập mong muốn. `GET tts-queue` trả trạng thái mọi item trên một URL. Hàng đợi khoá theo `(principal.id, sid)`. `GET /v1/clips/{clipId}` trả Opus. Clip dùng chung giữa các principal vì id theo nội dung. Một stream TTS duy nhất, hoặc số stream spike model chọn. Trong lúc `state: loading`, `PUT` vẫn nhận và giữ hàng đợi.

**Kết quả nhìn thấy**: gửi 30 câu, lấy về 30 clip nghe được.

**Unit**: item epoch cũ bị bỏ. Clip trùng id không sinh lại. Item `dueS` sớm hơn chạy trước. Gửi lại cùng tập không tạo job trùng. `GET tts-queue` phản ánh đúng `queued → running → ready`. Hai principal giả dùng cùng `sid` không ghi đè hàng đợi của nhau, và cùng một câu chỉ sinh một clip.

**Live**: skill `verify` gửi `PUT tts-queue` với 30 câu tiếng Việt cố định, poll `GET tts-queue` tới khi cả 30 item `ready`, rồi tải `GET /v1/clips/{clipId}` cho từng clip. Cả 30 trả 200. `ffprobe` đọc được cả 30 file, độ dài lệch `X-Duration-S` ≤ 0,05 s. Thêm một lượt tải 1 clip từ service worker của extension do skill `verify` nạp (manifest không có host permission): `X-Duration-S` đọc được, khác `null`.

**Perf**: TTFA p95 (từ `PUT` tới khi item có `dueS` sớm nhất trả 200) và RTF trung bình trên 30 câu đó, đo bằng script `verify` trên máy đích. Baseline của spike model. Fail nếu TTFA p95 hoặc RTF vượt baseline quá 10%.

### Phụ đề qua server

**Thay đổi**: `GET /v1/captions/{videoId}?lang=`. Gọi yt-dlp phiên bản ghim, chuyển json3 hoặc vtt thành `Cue[]`, bỏ event chỉ chứa xuống dòng, cache kết quả trên đĩa. 429 từ YouTube thành 429 kèm `Retry-After`. Không có track thì 404. Biến môi trường `YD_YTDLP=fake429` thay yt-dlp bằng bản giả luôn báo 429, để live của PR lấy phụ đề kiểm được nhánh này trong trình duyệt.

**Kết quả nhìn thấy**: `curl` có token trả danh sách cue của một video có phụ đề.

**Unit** (yt-dlp thay bằng fake ở ranh giới process):

- `subs.en.json3` → 61 cue.
- `s_iG9CE55wbtY.en-orig.json3` → 584 cue (event chỉ có `"\n"` bị bỏ). Số cặp cue liên tiếp chồng nhau sau khi cắt `endS` = 0 (trước khi cắt là 555). Trung vị `endS − startS` = 1,76 s.
- File vtt → cue đúng thời gian.
- yt-dlp báo 429 → HTTP 429 + `Retry-After`. Không có track → 404.

**Live**: `curl /v1/captions/dQw4w9WgXcQ?lang=en` với token trả ≥ 1 cue. Ca này chạy được trên runner, vì yt-dlp đã lấy được phụ đề của video này từ runner. Gọi lần hai trả từ cache, log server không có lần gọi yt-dlp mới.

**Perf**: thời gian lần gọi đầu cho video 20 phút, so với thời gian nguồn server của spike phụ đề. Fail nếu p95 vượt spike phụ đề quá 20%. Lần gọi từ cache ≤ 100 ms (đề xuất).

**Chưa chốt**. Ca unit `subs.en.json3` và `s_iG9CE55wbtY.en-orig.json3` dùng phụ đề thật, nhưng repo đang public nên khung dự án không commit hai file này. Chọn một: giữ hai file ở máy local ngoài repo và chạy các ca này ngoài CI, hoặc thay bằng fixture tổng hợp có cùng tính chất (cue chồng nhau, event chỉ có xuống dòng) và đổi số mong đợi theo fixture. PR lấy phụ đề cũng dùng các số này.

### Lấy phụ đề

**Thay đổi**: MAIN world đọc track và chặn timedtext, dự phòng `/v1/captions`. Chọn track. Gộp cue thành segment. Báo "chưa hỗ trợ" khi không có phụ đề hoặc là livestream. Thay fixture nếu spike phụ đề chưa thay.

**Kết quả nhìn thấy**: bật extension trên video có phụ đề, danh sách segment có sẵn. Video không phụ đề hiện "chưa hỗ trợ".

**Unit**:

- Fixture cho số segment ổn định (snapshot).
- Event chỉ có xuống dòng bị bỏ.
- `endS` của cue ASR cắt theo quy tắc ở mục "Mô hình dữ liệu": cùng hàm, cùng kết quả với PR phụ đề qua server trên cùng fixture (0 cặp chồng, 584 cue).
- Nguồn trong trang trả 0 byte thì chuyển sang nguồn server. Request tới `/v1/captions` mang header `Authorization`.
- `/v1/captions` trả 429 kèm `Retry-After: 30` thì không gọi lại trước 30 s. Trả 429 không có `Retry-After` thì dùng lịch backoff mặc định.

**Live**: trên trang fixture, đủ ba nhãn (đọc được, không có track, có track nhưng lỗi). Với server chạy `YD_YTDLP=fake429`, log của service worker ghi `Retry-After` đọc được (khác `null`), và log server không có request `/v1/captions` thứ hai trong thời hạn đó. Trên YouTube thật bằng profile có giao diện, nhãn khớp bảng của spike phụ đề cho cả 15 video.

**Perf**: thời gian từ lúc bật tới khi có segment chứa playhead, đo bằng timestamp trong log của skill `verify`. Baseline: thời gian tới cue đầu tiên của spike phụ đề cho từng nguồn. Fail nếu p95 vượt spike phụ đề quá 20%. Gộp cue cho file ASR 1167 event ≤ 50 ms trong unit bench (đề xuất).

### Provider dịch

Chờ duyệt: popup chọn provider, ô key, xin optional host permission.

**Thay đổi**: gtx mặc định, API kiểu OpenAI (URL, key, model, xin optional host permission), cache bản dịch, thông báo lỗi, backoff theo spike dịch.

**Kết quả nhìn thấy**: chọn provider trong popup, phụ đề dịch xuất hiện. Lỗi hiện thông báo cụ thể.

**Unit**: 429 được backoff đúng lịch của spike dịch. Kết quả AI lệch id bị từ chối và gửi lại. Batch gtx tách lại đúng số dòng.

**Live**: trên trang fixture với provider giả (server HTTP giả trả gtx đã ghi), dịch hết video 10 phút, segment thiếu = 0. Một lượt với gtx thật trên máy người dùng.

**Perf**: thời gian dịch xong 60 s đầu tính từ lúc bật, và số request cho video 20 phút. Baseline: p95 mỗi batch và cỡ batch của spike dịch. Fail nếu thời gian 60 s đầu vượt p95 của spike dịch × 1,2, hoặc số request vượt `ceil(số segment / cỡ batch của spike dịch)` cộng số lần thử lại.

### Chế độ chỉ phụ đề

**Thay đổi**: overlay song ngữ hoặc chỉ bản dịch, cỡ chữ, màu, vị trí. Nút trên player, phím tắt theo câu hỏi "Phím tắt". Popup đầy đủ, mở rộng popup của PR ghép cặp server. Chế độ chỉ phụ đề không cần server. Popup hiện server đang dùng: loại (máy này, mạng riêng, internet) và host, không hiện token. Khi server không trả lời, nút "Lồng tiếng" bị khoá kèm lý do theo `ServerEndpoint.kind` (local: lệnh khởi động; máy khác: URL và lỗi), còn "Chỉ phụ đề" vẫn bật được.

**Kết quả nhìn thấy**: tắt server, bật "Chỉ phụ đề", phụ đề dịch hiện đúng lúc.

**Unit**: overlay chọn đúng nội dung theo chế độ song ngữ hoặc chỉ bản dịch. Cài đặt kiểu chữ lưu và đọc lại đúng. Nút không bị chèn hai lần khi player dựng lại. Popup chọn đúng thông báo cho từng `kind` khi server không trả lời. Popup không bao giờ hiển thị token.

**Live**: tắt server, chế độ chỉ phụ đề vẫn chạy, tốc độ 1,5× giữ nguyên, phụ đề gốc của YouTube ẩn. Phím tắt bật và tắt được. Trỏ URL server tới một IP LAN không có server: popup hiện "Không kết nối được tới <URL>", "Chỉ phụ đề" vẫn chạy.

**Perf**: độ trễ từ lúc `currentTime` vượt `startS` tới khi overlay đổi chữ, đo bằng `requestVideoFrameCallback` trên trang fixture. Chưa có baseline. Fail nếu p95 > 150 ms (đề xuất).

### Scheduler lồng tiếng

**Thay đổi**: state machine gồm lookahead, `pausedBy`, `epoch`, bỏ clip cũ, quảng cáo, SPA. Hai thanh âm lượng, hạ nhỏ tiếng gốc. Đường phát mà spike gọi server chọn.

**Kết quả nhìn thấy**: bật lồng tiếng, giọng Việt phát theo câu. Tua thì chuyển ngay sang câu mới.

**Unit**: từng chuyển trạng thái của state machine. `pausedBy=user` không bao giờ tự chạy lại. Tăng `epoch` thì clip cũ bị bỏ dù về muộn. `.ad-showing` chuyển sang `pausedBy=ad`.

**Live**: kịch bản của spike đồng bộ trên trang fixture với server của PR hàng đợi TTS. Câu cũ được phát = 0. Tự chạy lại sau khi người dùng pause = 0.

**Perf**: số lần và tổng giây video phải dừng chờ trên video chuẩn 10 phút, lệch hình–giọng p95. Đo bằng log của skill `verify`. Baseline: số dừng mô phỏng của spike model và độ lệch của spike đồng bộ. Fail nếu vượt baseline quá 10%.

### Khớp nhịp

**Thay đổi**: chỉnh tốc độ giọng và video có giới hạn, theo công thức ở mục 7 của báo cáo reverse `youtube-dubbing-playback-state-machine.md` (tóm tắt ở mục "Quyết định sản phẩm") và giới hạn của câu hỏi "Giới hạn khớp nhịp". Chỉ một chế độ: giá trị số thực không làm tròn. Không sao chép marker `+0.001` và chế độ hai chữ số của bản mẫu. Tốc độ tự đặt được nhận ra qua `appliedRate`.

**Kết quả nhìn thấy**: câu tiếng Việt dài hơn câu gốc được đọc nhanh hơn và video chậm lại vừa đủ.

**Unit**, tách hai nhóm:

- Công thức thuần, sai số 1e−9, lấy hệ số thô (trước clamp) từ bảng ca thử ở mục 9 của báo cáo reverse `youtube-dubbing-playback-state-machine.md`: ca 11 (V = 4, A = 6) → 0,8 và 1,2; ca 13 (V = 1, A = 9) → 0,2 và 1,8; ca 14 → c ≈ 0,7384615385, audio A ≈ 1,1076923077, B ≈ 1,4769230769.
- Clamp và setter, tính theo giới hạn của câu hỏi "Giới hạn khớp nhịp", không theo giá trị có marker của bản mẫu. Ví dụ nếu giữ giới hạn bản mẫu: ca 13 ở tốc độ 2× cho video `0,75 × 2 = 1,5` và giọng `1,5 × 2 = 3,0`. Nếu đặt trần tuyệt đối giọng 1,5×, giọng của ca 13 là 1,5. Test setter đọc lại `video.playbackRate` thật trên trang fixture và so với giá trị mong đợi, sai số 1e−6.

**Live**: trên video chuẩn có giọng giả dài hơn câu gốc, không câu nào đè lên câu sau quá 0,3 s. Khi tắt, `playbackRate` trở về đúng tốc độ người dùng chọn.

**Perf**: số lần đổi `playbackRate` mỗi phút trên video chuẩn, đo bằng log của skill `verify`. Chưa có baseline. Fail nếu vượt số câu mỗi phút × 2 (mỗi câu tối đa một lần đặt và một lần trả về), vì đổi tốc độ dày hơn thế là giật hình.

### Tách nền

**Thay đổi**: theo kết quả spike nguồn audio và spike model. yt-dlp, tách theo đoạn 30 s có crossfade, ưu tiên đoạn quanh playhead, chính sách ưu tiên CPU mà spike model chọn. Lệnh cập nhật yt-dlp. `PUT /v1/bg/{videoId}` nhận `videoId`, server tự chọn format, tính và trả `trackKey`. Lỗi nguồn trả mã cố định: `source_blocked`, `rate_limited`, `unavailable`. Nguồn audio là một interface bên trong server, nên sau này thay được nguồn khác mà không đổi API.

**Kết quả nhìn thấy**: manifest của một video tăng dần số đoạn sẵn sàng, đoạn tải về nghe được nền không lời.

**Unit**: manifest đúng sau khi tua. Đoạn quanh playhead mới được xếp trước. Ranh giới crossfade đúng độ dài. Nguồn lỗi 429 thì `state: error` kèm `rate_limited`. Nguồn giả báo "Sign in to confirm you're not a bot" thì `error: source_blocked`. Hai lần `PUT` cùng `videoId` trả cùng `trackKey` và chỉ tạo một job.

**Live**: skill `verify` chạy với file audio cục bộ 3 phút làm nguồn, không gọi YouTube. PR này tạo file đó dưới `server/tests/fixtures/`. `PUT /v1/bg/{videoId}` rồi tua tới phút 2: đoạn chứa phút 2 sẵn sàng trước các đoạn còn lại. `GET seg` trả audio đúng độ dài.

**Perf**: khi tách chạy cùng TTS, đo TTFA p95 của TTS và thời gian tới đoạn nền đầu tiên ở playhead. Baseline: tổ hợp tương ứng của spike model. Fail nếu TTFA p95 tăng quá `maxTtfaIncrease` (mặc định đề xuất 25% nếu spike model không suy ra được), hoặc thời gian tới đoạn đầu vượt spike model quá 20%.

### Phát nhạc nền

**Thay đổi**: đoạn có nền thì tắt tiếng video, phát nền đồng bộ. Đoạn chưa có thì hạ nhỏ tiếng gốc. Xem lại dùng cache ngay.

**Kết quả nhìn thấy**: đang nghe tiếng gốc nhỏ, tới đoạn đã có nền thì chuyển sang nền không lời.

**Unit**: bộ trộn chọn nguồn theo từng đoạn (có nền thì tắt tiếng video và phát nền; chưa có thì hạ tiếng gốc). Đoạn nền về sau khi đã tua đi thì không phát.

**Live**: tua vào đoạn đã có nền, chuyển sang trong ≤ 1 s. Mở lại video đã xem, đoạn có cache phát nền ngay từ giây đầu.

**Perf**: lệch hình–nền p95 sau khi tua và sau khi đổi tốc độ, đo bằng log của skill `verify`. Baseline của spike đồng bộ. Fail nếu vượt baseline quá 10%.

### Trần cache

**Thay đổi**: trần chỉnh được, xoá theo lần dùng cuối, `GET /v1/cache` và `DELETE /v1/cache/{key}`.

**Kết quả nhìn thấy**: đặt trần nhỏ, cache tự xoá video cũ nhất.

**Unit**: vượt trần thì xoá đúng track cũ nhất. Không xoá track đang phát. Xoá theo key chỉ xoá file của key đó.

**Live**: `PUT /v1/config` đặt trần nhỏ, sinh cache cho 3 track fixture (PR này tạo dưới `server/tests/fixtures/`). `GET /v1/cache` cho tổng ≤ trần và track cũ nhất đã mất. `DELETE` một key rồi thư mục của key đó không còn.

**Perf**: thời gian một lượt dọn với 10.000 file trên đĩa, đo bằng unit bench. Chưa có baseline. Fail nếu > 2 s (đề xuất).

### Shorts

**Thay đổi**: nhận player Shorts, video tự lặp, vị trí nút.

**Kết quả nhìn thấy**: lồng tiếng chạy trên Shorts, sang vòng lặp sau vẫn đúng.

**Unit**: nhận ra URL `/shorts/` và player Shorts. `currentTime` nhảy về gần 0 thì tăng `epoch` và lên lịch lại từ đầu.

**Live**: 3 Shorts lồng tiếng đủ một vòng, sang vòng sau phát lại đúng. Trên YouTube thật bằng profile có giao diện.

**Perf**: N/A. Shorts dùng chung scheduler và đường phát của PR scheduler lồng tiếng, perf đo ở PR đó đã phủ.

### Installer

**Thay đổi**: Mac native, script cho Linux và WSL, Windows, Docker image CPU. Lệnh gỡ chỉ xoá thư mục dự án.

- Cuối lần cài, in URL server và token để dán vào trang cài đặt. Token là token server sinh lần đầu khởi động.
- Cờ `--listen local|lan|tailscale` đặt `YD_BIND` và `YD_PUBLIC_URLS`, mặc định `local`.
  - `tailscale` đọc IP và tên MagicDNS từ `tailscale status --json`. Trường `DNSName` có dấu chấm cuối (`myhost.tailnet-example.ts.net.`), nên installer cắt dấu chấm trước khi ghi `YD_PUBLIC_URLS` và in URL.
  - Trong WSL mà không có lệnh `tailscale`, installer thử `/mnt/c/Program Files/Tailscale/tailscale.exe`. Không có nữa thì yêu cầu người dùng nhập IP hoặc tên MagicDNS bằng tay.
- `YD_PUBLIC_URLS` chứa mọi tên mà trang cài đặt nhận và người dùng có thể gõ, vì server không tự suy tên:
  - `tailscale`: IP 100.x đầu tiên trong `Self.TailscaleIPs`, FQDN `DNSName` đã cắt dấu chấm, và nhãn đầu của `DNSName` (tên MagicDNS ngắn). Nếu `HostName` viết thường khác nhãn đầu thì không ghi `HostName`, vì MagicDNS chỉ phân giải nhãn đầu.
  - `lan`: IP của interface đi ra default route, và `hostname` viết thường, cắt ở dấu chấm đầu. Không ghi `hostname -f`, vì trên WSL nó trả `myhost.localdomain`, phân giải ra `127.0.1.1`.
  - Bỏ trùng. Cổng là cổng người dùng gõ. Với Docker, đó là cổng publish ở host.
  - Ví dụ: `tailscale` cho `http://100.64.0.10:<port>,http://myhost.tailnet-example.ts.net:<port>,http://myhost:<port>`. `lan` cho `http://10.0.0.20:<port>,http://myhost:<port>`.
  - Installer in tất cả các URL này, đặt URL đầu lên trên làm URL khuyên dùng. README ghi: muốn dùng thêm tên nào thì thêm URL đó vào `YD_PUBLIC_URLS`, và xem dòng log "Host cho phép" của server.
- Docker mặc định `-p 127.0.0.1:<port>:<port>`, chỉ mở ra ngoài khi người dùng chọn `lan` hoặc `tailscale`. Ranh giới loopback của Docker nằm ở tham số `-p`, không ở địa chỉ bind. Image luôn đặt `YD_BIND=0.0.0.0`, vì server bind `127.0.0.1` trong container thì không nhận được kết nối publish. Installer đặt `YD_PUBLISHED=loopback` cho `--listen local` và `network` cho `lan`, `tailscale`, để cảnh báo của server khớp với thực tế.
- README có ba mục:
  - Dùng server trên máy khác: LAN, Tailscale HTTP, `tailscale serve` HTTPS.
  - Đặt server sau reverse proxy có tên miền HTTPS, với một cấu hình Caddy mẫu và đúng `YD_PUBLIC_URLS`.
  - Rủi ro YouTube chặn IP datacenter khi chạy trên máy thuê.
- v1 không tự động hoá việc thuê máy.

**Kết quả nhìn thấy**: một lệnh cài, một lệnh gỡ. Lệnh cài in ra URL và token.

**Unit**:

- Lint script (shellcheck, PSScriptAnalyzer).
- `--dry-run` của lệnh gỡ chỉ liệt kê đường dẫn nằm trong thư mục dự án.
- `--dry-run` của lệnh cài với từng giá trị `--listen` in đúng `YD_BIND`, `YD_PUBLIC_URLS`, `YD_PUBLISHED` và tham số `-p` của Docker.
- Luật bất biến của `local`: bản native không bao giờ có `YD_BIND=0.0.0.0`. Bản Docker có `YD_BIND=0.0.0.0` trong container, nhưng `-p` luôn bắt đầu bằng `127.0.0.1:` và `YD_PUBLISHED=loopback`.
- Với output `tailscale status --json` ghi sẵn (có `DNSName` kết thúc bằng dấu chấm), `YD_PUBLIC_URLS` không có dấu chấm cuối.
- Môi trường WSL giả không có `tailscale` nhưng có `tailscale.exe` thì installer dùng `tailscale.exe`.
- Với cùng output ghi sẵn (`DNSName` `myhost.tailnet-example.ts.net.`, `TailscaleIPs` `["100.64.0.10","fd7a:…"]`), `--listen tailscale --dry-run` in `YD_PUBLIC_URLS` có đúng ba URL: IP, FQDN và `http://myhost:<port>`.
- Với `hostname` giả `Lap-330.localdomain` và IP default route giả `192.168.1.5`, `--listen lan --dry-run` in `http://192.168.1.5:<port>,http://lap-330:<port>`.
- Với Docker và cổng publish khác cổng trong container, URL mang cổng publish.

**Live**:

- Chạy lại kịch bản của spike cài trên từng hệ điều hành: cài, `verify` xanh, gỡ, diff danh sách file ngoài thư mục dự án rỗng.
- Docker `--listen local`: popup hiện "Server: OK" qua `http://127.0.0.1:<port>`, log server không có cảnh báo "đang mở cho máy khác", và `curl` qua IP LAN của máy bị từ chối kết nối.
- Trên một hệ điều hành có Tailscale, cài với `--listen tailscale` trên máy A. Từ trình duyệt máy B, trang cài đặt dán URL và token in ra, popup hiện "Server: OK". Vẫn từ máy B, lần lượt gõ tay ba dạng URL: IP 100.x, FQDN `.ts.net` và tên MagicDNS ngắn (nhãn đầu của `DNSName`). Cả ba đều cho "Server: OK", và log server máy A không có 403 nào.
- Lặp lại với `--listen lan`: máy B trong cùng LAN gõ IP LAN và `http://<hostname máy A>:<port>`. Tên máy chỉ được kiểm khi mạng đó phân giải được nó (mDNS hoặc DNS router). Không phân giải được thì ghi vào PR, không tính là fail.
- Kịch bản `tailscale serve` và reverse proxy trong README chạy tay một lần, ghi kết quả vào PR. Hai kịch bản này không thuộc lệnh verify tự động, vì chúng đổi cấu hình mạng của máy.

**Perf**: phút cài và dung lượng trên đĩa. Baseline của spike cài. Fail nếu vượt baseline quá 20%.

**Chưa chốt** (review cuối). Docker publish cổng khác cổng trong container thì Host loopback bị 403, vì server chỉ biết cổng nó nghe. Chọn một: installer luôn ghi `http://127.0.0.1:<publish>` và `http://localhost:<publish>` vào `YD_PUBLIC_URLS` khi chạy Docker, hoặc Docker chỉ publish cùng cổng. Chọn cách cùng cổng thì bỏ ca unit "cổng publish khác cổng trong container". Sau đó sửa luật 4 ở mục "Truy cập server" cho khớp.

## Câu hỏi cho chủ dự án

1. **Máy đo.** Máy CPU yếu nhất cho spike model và spike cài cụ thể là máy nào (CPU, RAM, hệ điều hành)? Mac là chip nào?
2. **Âm nền trên máy CPU.** Nếu spike model xác nhận tách nền chậm hơn tốc độ phát, bạn chọn: (a) chỉ dùng nền khi xem lại, (b) thêm nút "chuẩn bị trước" cho một video, hay (c) tắt âm nền mặc định trên máy CPU? Phương án (c) và nhánh "bỏ âm nền" ở câu "yt-dlp" là sửa dòng 11 của `decisions.md`.
3. **yt-dlp.** Server dùng yt-dlp để tải audio và lấy phụ đề dự phòng. Cách này trái điều khoản YouTube. Bạn có chấp nhận cho nhóm dùng riêng không? Nếu spike nguồn audio cho thấy cần cookie YouTube mới ổn định, bạn có cho server đọc cookie không, hay bỏ âm nền khỏi v1 (lật dòng 11 của `decisions.md`)?
4. **Ngưỡng của spike phụ đề.** Bao nhiêu trên 15 video đọc được phụ đề thì làm tiếp?
5. **Video đã có phụ đề tiếng Việt thủ công.** Dùng thẳng, không dịch lại? Có muốn thử YouTube tự dịch (`tlang=vi`) làm thêm một lựa chọn không?
6. **Giới hạn khớp nhịp** (PR khớp nhịp chờ câu này). Giữ số của bản mẫu (video 0,75–1,25, giọng 0,9–1,5, nhân với tốc độ đang xem; ở 2× giọng có thể lên 3×) hay đặt trần tuyệt đối, ví dụ giọng không quá 1,5× kể cả khi xem ở 1,5×?
7. **Phím tắt** (PR chế độ chỉ phụ đề chờ câu này). Alt+D trùng phím vào thanh địa chỉ, và trên Chromium 160 Linux nó bị bỏ khi đăng ký. Bạn chọn phím nào làm mặc định? Ví dụ Alt+Shift+D, Ctrl+Shift+Y. Người dùng vẫn đổi được ở `chrome://extensions/shortcuts`.
8. **Dịch dự phòng và cache.** Nếu gtx hay bị 429, có thêm Cloud Translation Basic (cần key và billing) không? Dung lượng cache mặc định là bao nhiêu (ví dụ 5 GB)?
9. **Cập nhật cho bạn bè.** git pull, file zip hay script tự cập nhật? Có cần nút "sao chép chẩn đoán" không?
10. **Phiên bản trình duyệt.** Phiên bản tối thiểu của Chrome và Edge cần hỗ trợ.
11. **Sửa decisions.md dòng 4.** Dòng đó ghi "server local trên máy mỗi người dùng (không có server chung)". Bạn có đồng ý đổi thành "server chọn được, mặc định local; sau này có server host chung" không? Kế hoạch đã viết theo ý mới.
12. **Đo yt-dlp từ máy thuê.** v1 không giải rủi ro IP datacenter. Có muốn spike nguồn audio thêm một lượt đo từ một VPS ngay bây giờ để biết sớm mức độ, hay để tới lúc chọn máy thuê?
13. **LAN qua HTTP.** Kế hoạch cho phép `http://` trong LAN, kèm dòng nhắc rằng token đi qua mạng dạng rõ. Bạn muốn giữ như vậy, hay bắt buộc HTTPS (hoặc Tailscale) với mọi server không ở máy này?
