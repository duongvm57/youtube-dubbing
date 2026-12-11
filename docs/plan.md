# plan.md: kế hoạch nhiều phase cho youtube-dubbing (bản bổ sung "server chọn được", dựa trên bản đã duyệt vòng 3)

## Goal

Chủ dự án cần một bản kế hoạch trước khi tạo requirement trên m-loop. Bản kế hoạch gồm phản biện bản ý tưởng, kiến trúc extension MV3 với server lồng tiếng, và chuỗi PR theo thứ tự merge. PR đầu là khung dự án kèm lệnh verify. Các spike S1–S7 đứng trước mọi PR tính năng. Lần chạy này không viết code và không commit.

**Bản bổ sung (requirement #3).** Server không còn chỉ chạy trên máy người dùng. Người dùng nhập URL server trong trang cài đặt. URL có thể trỏ tới server local (`127.0.0.1`), tới một máy khác qua mạng riêng (LAN, hoặc Tailscale bằng IP 100.x, tên MagicDNS hay HTTPS qua `tailscale serve`), hoặc tới một server ngoài internet có tên miền HTTPS. v1 mặc định dùng local. v1 xác thực bằng token, và thiết kế để sau này thêm đăng nhập tài khoản mà không phải đổi API. Extension chỉ gửi `videoId`, server tự lấy audio và trả âm nền. Thay đổi nhỏ nhất đáp ứng yêu cầu này: sửa lớp xác thực, API, đường phát, S4 và năm PR (R0, F1, F1b, F5, F12), kèm hai chỉnh nhỏ ở F2 và F8 do API đổi. Thứ tự merge và đồ thị phụ thuộc giữ nguyên. Danh sách từng chỗ sửa nằm ở mục "Thay đổi so với bản đã duyệt" cuối file.

## Route

- Playbook: **Multi-phase plan** (`pstack-poteto-mode/playbooks/multi-phase-plan.md`). Brief yêu cầu đúng playbook này, disposition answer-only.
- Bước 2 của playbook yêu cầu giải câu hỏi mở bằng prototype. Mình chạy các prototype rẻ dưới `prototypes/` (workspace root, ngoài checkout). Vòng 2 thêm `prototypes/p6-rerun/` để lưu output cho các số trước đây chỉ quan sát lúc chạy (N10).
- Checkout `./youtube-dubbing`: nhánh `feature/requirement-1-20261211-0642`, head `5f10065` (`chore(repo): initial commit`). Repo chỉ có `README.md` và `.gitignore`. Không có thay đổi nào trong repo.
- Nguồn đã đọc toàn văn: `decisions.md`, `review-astra.md`, `cross-astra.md`, `cross-neon.md`, `brief.md`, các mục §1–§7 và §9 của `youtube-dubbing-playback-state-machine.md` (viết tắt PSM), §1/§2/§4/§6/§7 của `youtube-dubbing-backend-contracts.md` (BC), ma trận của `youtube-dubbing-feature-parity.md` (FP), §1 của `youtube-dubbing-reverse-engineering.md` (RE). `review-neon.md` chỉ đọc qua hai bản cross-review vì chúng trích nó theo từng dòng. Vòng 2 và vòng 3 đọc thêm `interrogate.md`.
- Bản kế hoạch cũ hơn ở `/home/me/yd-notes/plan-v1.md` được dùng làm đầu vào. Các phép đo của nó đã chạy lại.
- **Bản bổ sung (run `run-1796977673184521298`)** dùng bản sao y hệt của plan.md đã duyệt và interrogate.md. Lệnh `sha256sum` cho `3a6cd03d…80cdf78` và `cbef683d…f3ec9fa8`, khớp với requirement. Checkout ở nhánh `feature/requirement-3-20261211-0827`, head vẫn là `5f10065`. Phần đọc thêm gồm `decisions.md`, cùng §1 và §6 của BC và RE trong `<dubflow-reverse>/reports/`, để xem cách dubflow gửi session và lấy âm nền. Prototype mới đặt ở `prototypes/p7-remote/` của workspace này. Các đường dẫn `prototypes/p1…p6` nhắc trong file thuộc workspace của run cũ.
- Principle bản bổ sung áp dụng thêm (đã đọc toàn văn SKILL.md trong phiên này):
  - **Redesign from First Principles**: kiến trúc được viết lại như thể "server ở đâu cũng được" là giả định từ đầu, không vá thêm một nhánh "remote" vào thiết kế loopback. Vì vậy luật `Sec-Fetch-Site` và giả định bind 127.0.0.1 bị bỏ hẳn thay vì giữ cho chế độ local. Một bộ luật dùng chung cho mọi chế độ, chỉ danh sách Host khác nhau (mục 1 điểm 7).
  - **Model the Domain**: URL server được phân loại một lần thành `ServerEndpoint{url, kind: local|private|public}`. Danh tính người gọi là `Principal{id, role}`, lấy từ một chỗ duy nhất. Code dùng hai kiểu này thay vì so chuỗi URL rải rác hay đọc thẳng loại credential (mục 2).
  - **Experience First**: mặc định không xin host permission cho server, nên server không thêm cảnh báo nào lúc cài và không có hộp thoại khi đổi URL (E8). Trang cài đặt chặn `http://` ra internet với lý do cụ thể, thay vì để token đi qua mạng dạng rõ.
- **Vòng rework của bản bổ sung.** Interrogate trả `rework` với ba finding chặn C1–C3 (gate của adversary haiku chỉ nêu hai, tương ứng C1 và C2; file `interrogate.md` của lead nêu đủ ba) và năm finding không chặn N1–N5. Mình sửa cả tám chỗ, mỗi chỗ đánh dấu "(Rework Cx/Nx)" trong thân plan. Ba finding chặn được chạy lại bằng prototype riêng `prototypes/p8-rework/` (E10) trước khi viết phần sửa. Phần khác của bản bổ sung giữ nguyên. Bảng ánh xạ finding → thay đổi nằm ở mục "Thay đổi theo từng finding của interrogate bản bổ sung".
- **Vòng rework 2 của bản bổ sung.** Interrogate vòng 2 xác nhận phần sửa C1–C3, N1–N5 đứng vững và trả `rework` với một finding chặn, D1: server từ chối các tên Host mà trang cài đặt cho phép. Mình chạy lại D1 bằng prototype `prototypes/p9-host/` (E11) trước khi sửa. Hướng sửa chọn một nguồn duy nhất cho danh sách Host: `YD_PUBLIC_URLS` liệt kê từng tên, installer ghi sẵn tên ngắn, server không tự suy. Mình cũng sửa ba finding không chặn rẻ và có hại cho người dùng: N1, N2, N4. N3 được ghi kèm D1. Các chỗ sửa đánh dấu "(Rework D1)" hoặc "(Rework Nx của vòng 2)". Bảng ánh xạ nằm ở mục "Thay đổi theo từng finding của interrogate vòng 2 của bản bổ sung".
- Principle đã áp dụng ở bản đã duyệt:
  - **Sequence Work into Verifiable Units**: mỗi PR là một thay đổi kèm bằng chứng riêng. Spike đứng trước tính năng, server đứng trước scheduler. Vì vậy F2 (hàng đợi TTS) có test riêng trước khi F6 (scheduler) dùng nó.
  - **Model the Domain**: trạng thái phát gom vào một state machine có `pausedBy` và `epoch`, thay cho các cờ rời của bản mẫu (`stop`, `isSeeked`, `isSeekingForUpdate`, `suspended`, PSM §1).
  - **Experience First**: chế độ "Chỉ phụ đề" chạy không cần server. Lỗi phải hiện cho người dùng thay vì phát đoạn im lặng như bản mẫu (PSM §5).

## Bằng chứng đã chạy (2026-12-11, runner WSL2, 16 luồng CPU)

| # | Lệnh / prototype | Kết quả đo được |
|---|---|---|
| E1 | `curl https://huggingface.co/api/models/pnnbao-ump/<repo>`, đọc `cardData.license` (`prototypes/p1-hf-license/*.json`) | `VieNeu-TTS` (0.5B) apache-2.0 sha `6a05f88367`. `VieNeu-TTS-0.3B` apache-2.0 sha `406edb9e4e`. `VieNeu-TTS-0.3B-q4-gguf` **cc-by-nc-4.0** sha `48821655ae`. `VieNeu-TTS-q4-gguf` apache-2.0. `VieNeu-TTS-v3-Turbo` apache-2.0 sha `b5daee790b`, 88 file, gồm `onnx/`, `onnx_int8/`, 25 giọng trong `gguf/voices/`. `VieNeu-TTS-v3-Nano` apache-2.0. |
| E2 | `curl -sL https://raw.githubusercontent.com/pnnbao97/VieNeu-TTS/main/README.md` (`prototypes/p4-vieneu-readme/README.md`) | Dòng 508–510: CPU v3 Turbo fp32 RTF 0,55–0,62, nạp ~19 s; int8 0,35–0,37, cần VNNI, nạp ~14 s; Nano 0,22 (16 bước), nạp ~3 s. Đo trên i5 đời 12, Windows 11, ONNX 6 luồng (dòng 498). Dòng 523: CPU fp32 **hai stream TTS** cùng lúc cho RTF 1,19, "both stall". Dòng 524: CPU int8 hai stream TTS cho RTF 0,58–0,67, vẫn nhanh hơn thời gian thực. README không đo TTS chạy cùng tách nền. Dòng 115: "Option 1: CPU & macOS (minimal, torch-free)". `grep -i "mps\|metal\|mlx\|apple"` không ra dòng nào. Dòng 362–385: repo có sẵn server kiểu OpenAI `POST /v1/audio/speech`, `GET /v1/voices`, `GET /health`, Docker profile `api-cpu`. Dòng 385: `VIENEU_MAX_STREAMS` mặc định 1 trên CPU, "with a small queue and `429` beyond it". |
| E3 | `python3 -I prototypes/p3-captions/probe.py dQw4w9WgXcQ jNQXAC9IVRw` (`probe.out`) | Đọc được `captionTracks` từ trang watch (6 track và 2 track). Gọi `baseUrl&fmt=json3` không có `pot`: **HTTP 200, 0 byte** cho cả 4 track thử. |
| E4 | Chromium của MCP browser (HeadlessChrome 156, `navigator.webdriver=true`) mở `dQw4w9WgXcQ`, bật CC | Player tự gửi `/api/timedtext?...&potc=1&pot=...&fmt=json3`. Response của player cũng 200, 0 byte (file duy nhất được lưu: `prototypes/p3-captions/player-timedtext-72.json`, 0 byte). Các chi tiết sau **chỉ quan sát lúc chạy, không có file**: phiên bản HeadlessChrome 156, CC `aria-pressed=true` mà không có `.ytp-caption-segment`, gọi lại URL bỏ `pot` hoặc thêm `tlang=vi` đều 0 byte, `adaptiveFormats` audio không có `url` lẫn `signatureCipher` mà có `serverAbrStreamingUrl` (SABR). |
| E5 | `uvx yt-dlp` 2026.12.06, không Deno, không cookie. Lần 1: `prototypes/p5-ytdlp/`. Lần 2 (vòng này): `prototypes/p6-rerun/ytdlp.out` | Cảnh báo "No supported JavaScript runtime… some formats may be missing". Tải audio `-f 251` của `dQw4w9WgXcQ`: 3.433.755 byte. Wall time 3,66 s lần 1 (không lưu), 3,49 s lần 2 (`wall_s=3.49` trong `ytdlp.out`), interrogate đo 4,31 s. Lấy được URL format 251 cho 4/4 video khác, `iG9CE55wbtY` dài 1203 s (`ytdlp.out`). Phụ đề qua yt-dlp: 4/5 video có file (`s_*.json3`, `s_*.vtt`); video thứ 5 lỗi HTTP 429 (`s_9bZkp7q19f0.err`) sau khoảng 7 lượt tải phụ đề trong ~1 phút. |
| E6 | `python3 -I prototypes/p6-rerun/e6.py …` (`prototypes/p6-rerun/e6.out`); vòng 3 thêm `python3 -I prototypes/p6-rerun/m4.py …` (`m4.out`) | ASR của TED 20 phút (`s_iG9CE55wbtY.en-orig.json3`): 1167 event có `segs`, trong đó **584 event có chữ, trung vị `dDurationMs` 3,52 s**. 583 event còn lại chỉ chứa xuống dòng; 2,65 s là trung vị khi tính cả chúng. **Cue ASR chồng nhau** (`m4.out`): 555/583 cặp liên tiếp chồng lên nhau, tổng `dDurationMs` 2223 s trên dòng thời gian 1199 s. Cắt `endS` tại `startS` của cue có chữ kế tiếp thì trung vị còn 1,76 s, tổng 1145 s. Track `vi` thủ công: 1 cặp chồng; `subs.en.json3`: 0 cặp, cắt hay không đều ra 2,68 s. Mảnh kiểu `"we can't grasp"`, `"school this year"`. Video này có track `vi` thủ công (422 cue, trung vị 2,53 s). `subs.en.json3` của `dQw4w9WgXcQ`: 61 cue, trung vị 2,68 s. |
| E7 | `python3 -I prototypes/p2-gtx/gtx.py lines.json N` với N = 10/50/100 dòng thật của TED (`prototypes/p6-rerun/gtx.out`) | `translate.googleapis.com/translate_a/single?client=gtx`, không key: HTTP 200, vào 10/50/100 dòng ra đúng 10/50/100 dòng cùng thứ tự, 3952 ký tự ở N=100. Thời gian lần 2: 294/850/779 ms (lần 1 là 789/1146/1357 ms, không lưu; interrogate đo 256/581/958 ms). Chưa đo 429. |
| **E8** (bổ sung) | `prototypes/p7-remote/`. Đặt `python3 -I server.py <port> reqs-<v>.jsonl` (bind `0.0.0.0`, ghi header của mọi request; `?cors=1` thì trả CORS cho Origin gửi tới). Chạy `node run.mjs <ext> <port> <v>` (Playwright 1.65.2, **Chrome for Testing 159.0.8154.6 headless**, Linux WSL2) với 4 biến thể extension: `ext-hp` (`host_permissions` `http://*/*`, `https://*/*`), `ext-lo` (chỉ `127.0.0.1`, `localhost`), `ext-nohp` (không có), `ext-opt` (`optional_host_permissions`, chưa cấp). Đích: `127.0.0.1`, IP LAN `10.0.0.20`, IP Tailscale `100.64.0.10`, tên MagicDNS `myhost.tailnet-example.ts.net` (cùng máy, Tailscale 1.104.5 trên Windows host, `getent` trả `100.64.0.10`), `https://example.com` (không trả CORS), `https://httpbin.org/anything` (có CORS). Output: `summary.txt`, `headers.txt`. Chạy hai lần, lần 2 khớp từng dòng với lần 1 (`diff` in `SAME_AS_RUN1`). | **Service worker và trang extension** gọi được cả 4 đích HTTP mà không hỏi quyền LNA, với mọi biến thể host permission. Có host permission cho origin đích thì gọi được kể cả khi server không trả CORS. Không có host permission thì chỉ gọi được khi server trả CORS: GET không CORS → `Failed to fetch`, `?cors=1` → 200, PUT cũng 200 sau preflight. `ext-opt` chưa cấp quyền cho kết quả giống hệt `ext-nohp`. `ext-lo` chỉ được miễn CORS ở loopback; với 3 đích còn lại nó giống `ext-nohp`. **Header server nhận** (`headers.txt`): HTTP tới đích không phải loopback **không có `Sec-Fetch-*`** trong mọi ngữ cảnh, kể cả request của trang web. Ở loopback, không có host permission thì `Sec-Fetch-Site: cross-site` và GET có `Origin: chrome-extension://<id>`; có host permission thì `none` và GET không có Origin (giống K3). Không có host permission thì GET cũng mang Origin `chrome-extension://`, và request có `Authorization` sinh preflight `OPTIONS`. **Iframe extension nhúng trong trang `https://example.com`**: với 3 đích IP, kết quả giống trang extension (cùng luật CORS, `<audio>` phát được). Còn tên MagicDNS qua `http://` thì `Failed to fetch` và `<audio>` lỗi `media error 4` với mọi biến thể. Inferred: đây là mixed content bị chặn, vì đích theo IP literal không bị chặn. **Content script** trên `https://example.com`: cả 4 đích đều `Failed to fetch`. **Trang web** (main world `https://example.com`): cả 4 đích đều lỗi trước khi cấp quyền. Sau `grantPermissions(['local-network-access'])`, fetch có CORS và `<audio>` tới 3 đích IP thành công, mang `Origin: https://example.com`. Đích tên MagicDNS vẫn lỗi. Inferred: Chrome xếp `100.112.x` vào mạng local cho LNA. |
| **E9** (bổ sung) | `node prototypes/p7-remote/run2.mjs` (`res-run2.json`): service worker gọi `https://httpbin.org/anything` (echo header), rồi gọi 5 URL khác nhau có `Authorization` tới `http://10.0.0.20` với `Access-Control-Max-Age: 600` | Qua HTTPS, `ext-nohp` gửi `Origin: chrome-extension://hcin…` và `Sec-Fetch-Site: cross-site`, còn `ext-hp` không gửi Origin và gửi `Sec-Fetch-Site: none`. Server nhận **5 OPTIONS cho 5 GET** từ `ext-nohp` và 0 OPTIONS từ `ext-hp`. Cache preflight vì vậy tính theo từng URL, nên mỗi URL clip mới tốn thêm một round-trip. Thời gian mỗi request trên LAN cùng máy là 3–6 ms với cả hai biến thể, nhỏ đến mức không so được. |
| **E10** (rework) | `prototypes/p8-rework/`. (a) `srv.py` cài luật CORS đề xuất cho F1, bật/tắt `Access-Control-Expose-Headers` (`EXPOSE=1`) và CORS trên response lỗi (`ERRCORS=1`); `node hdr.mjs <ext> <base…>` cho service worker gọi `/clip` (200 + `X-Duration-S`), `/captions` (429 + `Retry-After`) và token sai (401) → `hdr.out`. (b) `node classify.mjs <URL…>` cài luật `ServerEndpoint` mới (mục 2) → `classify.out`. (c) `bash docker.sh`: hai container `node:22` cùng publish `-p 127.0.0.1:<port>:<port>`, một server bind `127.0.0.1`, một bind `0.0.0.0` → `docker.out` | (a) `ext-nohp`, server không Expose, không CORS khi lỗi: clip 200 nhưng `X-Duration-S` = null; 429 và 401 đều thành `Failed to fetch`. Thêm Expose: đọc được `X-Duration-S` = 3.5, lỗi vẫn `Failed to fetch`. Thêm cả CORS trên lỗi: đọc được `X-Duration-S` = 3.5, `429` kèm `Retry-After` = 30, `401`; giống nhau qua `127.0.0.1` và IP LAN `10.0.0.20`. `ext-hp` đọc được mọi thứ ở cả ba cấu hình. (b) `http://myhost:8765`, `http://lap-330:8765`, `*.home.arpa`, `*.lan`, `*.internal`, `[fd00::5]`, `[fe80::1]`, `169.254.10.20` → private; `http://dub.example.com`, `http://8.8.8.8`, `http://172.32.0.1`, `[2001:db8::1]` qua HTTP → từ chối; `[::1]` → từ chối, gợi ý `127.0.0.1`; `http://0x7f.1` được URL parser chuẩn hoá thành `127.0.0.1` → local. Tên có dấu chấm cuối (`…ts.net.`) giữ nguyên dấu chấm trong `origin`, nên phải tự cắt. `getent ahostsv4 lap-330` → `100.87.109.69 lap-330.tailnet-example.ts.net` (search domain `tailnet-example.ts.net`). (c) bind `127.0.0.1` → `curl` từ host `rc=56` (connection reset); bind `0.0.0.0` → `ok host=127.0.0.1:18954`; cùng container gọi qua IP LAN → `rc=7` (bị từ chối), tức publish loopback vẫn giữ server trong máy. |
| **E11** (rework D1) | `prototypes/p9-host/`. `python3 -I publicurls.py tailscale\|lan <port>` mô phỏng installer F12: `tailscale` đọc `Self.TailscaleIPs[0]` và `Self.DNSName` từ `/mnt/c/Program Files/Tailscale/tailscale.exe status --json`, cắt dấu chấm cuối, ghi thêm nhãn đầu; `lan` ghi IP của interface đi ra default route và `hostname` cắt ở dấu chấm đầu → `urls-ts.out`, `urls-lan.out`. `srv.py <port>` cài middleware Host/Origin/token theo chữ mục 1 điểm 7 sau rework D1 (danh sách = `YD_PUBLIC_URLS` + loopback, bind không thêm gì; 403 do Host trả lý do kèm CORS). Ba server `YD_BIND=0.0.0.0`: A với `urls-ts.out` (port 19101), B với `urls-lan.out` (19102), C không có `YD_PUBLIC_URLS` (19103). `node sw.mjs ../p7-remote/ext-nohp <base…>` cho service worker của extension không có host permission gọi health, `voices` có token và token sai → `sw.out`, log server ở `log-{a,b,c}.txt` | `urls-ts.out`: `http://100.64.0.10:19101,http://myhost.tailnet-example.ts.net:19101,http://myhost:19101` (`HostName` và nhãn đầu của `DNSName` đều là `myhost`). `urls-lan.out`: `http://10.0.0.20:19102,http://myhost:19102`. Server A: FQDN, `myhost`, `100.64.0.10`, `127.0.0.1` đều cho health 200, voices 200, token sai 401. Qua IP LAN `10.0.0.20` (không có trong danh sách của A): health 403 với body `{"error": "host_not_allowed", "host": "10.0.0.20:19101"}`, voices và token sai `Failed to fetch`. Server B: IP LAN và `myhost` đều 200/200/401. Server C: IP LAN cho 403 `host_not_allowed`, chỉ `127.0.0.1` cho 200/200/401. Dòng đầu của log in danh sách Host cho phép, ví dụ log A: `['100.64.0.10:19101', '127.0.0.1:19101', 'myhost.tailnet-example.ts.net:19101', 'myhost:19101', 'localhost:19101']`. Giới hạn: trên runner, `myhost` phân giải qua `/etc/hosts` ra `127.0.1.1` chứ không qua MagicDNS. Phép thử chỉ kiểm header Host mà server nhận, chưa kiểm máy thứ hai phân giải tên ngắn (live F12). |

Giới hạn của E8/E9: chạy headless trên một máy, nên request tới IP LAN và IP Tailscale thực ra quay về chính máy đó, chưa đi qua máy thứ hai. Chưa thử Chrome bản thương hiệu, Edge, Windows hay Mac. Chưa thử `tailscale serve` (HTTPS) vì lệnh này đổi cấu hình tailnet của chủ dự án và đăng ký chứng chỉ vào log Certificate Transparency công khai. Chưa thử server riêng có tên miền HTTPS; httpbin chỉ là một đích HTTPS công khai thay thế. Chưa thử cấp `optional_host_permissions` lúc chạy, vì hộp thoại cấp quyền không bấm được khi headless. Tất cả các ca này thuộc S4.

Giới hạn của bằng chứng: E3–E5 chạy từ một IP runner, trong môi trường tự động. Có ba giả thuyết cho việc timedtext trả 0 byte trong E3/E4, chưa tách được:
1. Headless/webdriver bị YouTube nhận diện.
2. IP runner bị chặn. Giả thuyết này yếu đi, vì cùng IP và cùng video, yt-dlp vẫn lấy được `subs.en.json3` (8325 byte, 61 cue).
3. Dạng request hoặc client: yt-dlp dùng client khác (visionos player API, `formats.out`) với trang web. Có thể chỉ request kiểu web player bị đòi `pot` hợp lệ.

E5 chỉ có 5 video phổ biến, n quá nhỏ để ra tỉ lệ.

## Answer

### 1. Phản biện bản ý tưởng, rủi ro và spike

**Hai prototype làm đổi thứ tự rủi ro.**

- **Nguồn audio (rủi ro 1) dễ hơn bản review nghĩ, rủi ro chuyển sang độ bền.** yt-dlp không Deno, không cookie tải được nguyên file audio trong vài giây (E5). Có nguyên file thì kịch bản "bật ở phút 6, tua về phút 2" không còn là vấn đề nguồn. Phần còn rủi ro là:
  - yt-dlp tự báo chạy không JS runtime đã bị deprecate, có thể thiếu format (E5).
  - YouTube trả 429 theo IP khi gọi dồn (E5).
  - yt-dlp phải cập nhật thường xuyên. Installer cần lệnh cập nhật riêng.
  - Extension không tự lấy được audio từ player response, vì format audio không có URL mà đi qua SABR (E4, quan sát lúc chạy). Nguồn audio vì thế nằm ở server.
  - Tải audio YouTube bằng yt-dlp trái điều khoản của YouTube. Dùng riêng trong nhóm nhỏ, nhưng chủ dự án cần biết và chấp nhận (Q3).
  - **(Bổ sung) Server đặt ở máy thuê có thể bị YouTube chặn IP.** Luồng giống dubflow: extension chỉ gửi `videoId`, server tự lấy audio. Dubflow gọi `GET /api/v2/backgroundAudio/getBackgroundAudio?videoId=` và nhận về một URL (BC §6 dòng 286, RE §6 dòng 217). Khi server chạy trên máy thuê, yt-dlp gọi YouTube từ IP datacenter. Mọi người dùng chung một IP, nên ngưỡng 429 theo IP của E5 (khoảng 7 lượt tải phụ đề mỗi phút) bị chia cho cả nhóm. Inferred, chưa đo: IP datacenter còn dễ gặp màn "xác nhận không phải bot" hơn IP nhà. Nguồn phụ đề dự phòng của F3a chịu cùng rủi ro. **v1 không giải quyết.** Thiết kế không chặn hướng giải sau này: cache theo `videoId` dùng chung cho mọi người dùng nên mỗi video chỉ tải một lần, và các nguồn audio khác nhau chỉ thay phần bên trong server, API không đổi (mục 2). S1 vẫn đo từ IP nhà như cũ. Q12 hỏi khi nào cần đo từ máy thuê.
- **Phụ đề (rủi ro 2) mới là phép quyết định làm hay không, và khó hơn bản review nghĩ.** Không có cue kèm timestamp thì không có dịch, TTS hay gì khác. Âm nền thì có phương án dự phòng sẵn (tiếng gốc hạ nhỏ). Trong E3 và E4, timedtext trả 0 byte kể cả với URL có `pot` do chính player tạo. Hệ quả:
  - S2 phải chạy trên trình duyệt thật của người dùng, có đăng nhập và không headless. Kết quả trên runner không đại diện.
  - Lệnh verify tự động (Playwright Chromium) không dùng được phụ đề YouTube thật. R0 phải có trang fixture giả lập player cùng response phụ đề ghi sẵn. Kiểm tra trên YouTube thật chạy bằng profile có giao diện trên máy người dùng.
  - Có một nguồn thứ hai: server gọi yt-dlp lấy phụ đề (E5 lấy được 4/5, kèm ASR và track `vi`). Kiến trúc có hai nguồn: lấy trong trang trước, server yt-dlp làm dự phòng. S2 đo cả hai. Endpoint server do PR F3a làm.
  - Bản mẫu không chỉ đọc phụ đề trong trang. Nó còn gọi backend riêng `getYoutubeSubtitleList` (BC §6, RE §1). Độ ổn định của bản mẫu vì vậy không chứng minh cách đọc chỉ trong trình duyệt là đủ.
- **TTS và tách nền có thể tranh CPU. Đây là giả thuyết để S3 kiểm, chưa phải sự thật.** Dữ liệu duy nhất có là hai stream **TTS** cùng lúc: fp32 cho RTF 1,19 và khựng, int8 cho RTF 0,58–0,67 và vẫn kịp (E2, dòng 523–524). Chưa có số đo TTS chạy cùng tách nền. Tách nền bằng Demucs trên CPU mất khoảng 1,5 lần thời lượng (README Demucs, theo cross-astra và cross-neon; mình chưa mở nguồn gốc). Hệ quả:
  - Chính sách mặc định đề xuất: server ưu tiên TTS, chỉ tách nền khi hàng đợi TTS rỗng. S3 đo cả hai chính sách (ưu tiên tuyệt đối và chạy song song có giới hạn luồng) rồi chọn.
  - Nếu S3 xác nhận tranh chấp, lời hứa "nền sẵn sàng ở vị trí đang xem thì chuyển sang" trên CPU chủ yếu có lợi khi xem lại. Chủ dự án chọn hành vi ở Q2.
  - S3 phải đo tổ hợp "TTS + tách nền + Chrome phát 1080p" trên cùng máy, không đo riêng lẻ.
- **Lý do "Mac cài native vì Docker không dùng được Metal/MLX" chưa được README VieNeu xác nhận cho phần TTS.** README không nhắc Metal, MPS hay MLX, và xếp macOS chung đường "CPU & macOS, torch-free" (E2, dòng 115). Chưa kiểm được VieNeu có dùng tăng tốc nào trên Mac hay không. Phần chắc chắn hưởng lợi từ MLX là tách nền (demucs-mlx). Quyết định cài native trên Mac vẫn giữ. S3 không được giả định Mac nhanh hơn về TTS. Số 26–34× của demucs-mlx mới đo trên M4 Max (cross-astra §2).

**Chỗ bản ý tưởng sai hoặc chưa chính xác.**

1. "Bản mẫu xoá hàng đợi nhưng không dừng tác vụ đang chạy" chỉ đúng một phần. `queue.clear()` không huỷ task đang chạy (PSM §4). Nhưng `pipeline.stop()` có abort request dịch, TTS và tải MP3 qua AbortController (PSM §5). Lỗi thật nằm ở thời điểm: `stop` chạy trong task đã tuần tự hoá, và có cuộc đua 200 ms. Bài học cho bản mới: chặn câu cũ bằng `epoch` ở client. Huỷ ở server chỉ để tiết kiệm CPU.
2. "Backend trả URL nhạc nền đã tách sẵn" mới xác nhận được một nửa. Endpoint `getBackgroundAudio?videoId=` trả một chuỗi URL (BC §6). CRX không chứa code tách (FP, "Ranh giới" mục 3).
3. Giấy phép: `decisions.md:3` ghi "0.3B CC BY-NC". Đo lại: repo 0.3B gốc là apache-2.0, chỉ bản GGUF q4 của 0.3B là cc-by-nc-4.0 (E1). Không cần lật quyết định. Ghi giấy phép theo từng artifact.
4. Thiếu v3 Turbo và v3 Nano trong `decisions.md`. Upstream mặc định dùng v3 Turbo (E2, dòng 137). S3 giữ cả bốn ứng viên.
5. Khớp nhịp: bản mẫu dùng `cVideo = 2V/(V+A)`, `cAudio = 2A/(V+A)` khi A > V, clamp video 0,75–1,25 và giọng 0,9–1,5, **rồi nhân với tốc độ người xem** (PSM §7). Ở 1,5× giọng có thể lên 2,25×. Giới hạn tuyệt đối là Q6.
6. Alt+D là phím đưa con trỏ vào thanh địa chỉ trên Chrome và Edge (Windows, Linux). Interrogate đo trên Chromium 160 Linux: khai báo `suggested_key` Alt+D thì `chrome.commands.getAll()` trả `shortcut ""`, tức phím bị bỏ khi đăng ký; Alt+Shift+K và Ctrl+Shift+Y thì được gán (interrogate.md N6, mình chưa chạy lại). Windows, Mac và Edge chưa thử. Trên Mac, Option+D sinh ký tự "∂". Chủ dự án chọn phím ở Q7.
7. **(Viết lại ở bản bổ sung.)** Server có thể chạy local, trên máy khác trong mạng riêng, hoặc ngoài internet. Vì vậy lớp xác thực không được dựa vào việc người gọi ở cùng máy. Bind `127.0.0.1` vốn cũng chỉ giới hạn giao diện lắng nghe, không xác thực được ai gọi (cross-astra §1). Trên Chromium 160, Local Network Access chặn request của trang web vào loopback tới khi người dùng cấp quyền (interrogate.md N4). E8 cho thấy cùng cơ chế áp cho IP LAN và IP Tailscale, và sau khi cấp quyền, trang web gọi tới được cả ba loại đích. Một người dùng lỡ bấm cho phép là đủ để trang lạ gọi vào server. Server ngoài internet thì không có LNA che chắn. Luật dưới đây giống nhau ở mọi chế độ, chỉ danh sách Host khác nhau:
   - **Bearer token là lớp xác thực chính, ở mọi chế độ.** Header là `Authorization: Bearer <credential>`. v1 có một loại credential: token server tự sinh **lần đầu khởi động** (K2), lưu trong thư mục dữ liệu và in ra log. Server đổi credential thành `Principal{id, role: owner|user}` tại một chỗ duy nhất; token v1 cho `role: owner`. Sau này thêm đăng nhập tài khoản theo kiểu dubflow: người dùng đăng nhập trên web, extension gửi session. Dubflow gửi session trong header `Ck` (BC §1 dòng 29–30). Mình dùng lại `Authorization: Bearer` cho session, nên endpoint, header và shape response không đổi; chỉ thêm một loại credential ở bước giải credential. Mọi endpoint đều đòi credential, trừ hai ngoại lệ: `GET /v1/health`, và URL ký của đường phát C nếu S4 chọn C (mục 2).
   - **Kiểm Origin khi request có Origin**: có thì phải là `chrome-extension://<bất kỳ id>`, kể cả với `/v1/health` và preflight `OPTIONS`. Server không ghim extension id, vì bản unpacked đổi id theo đường dẫn cài (interrogate.md M1), và `decisions.md:5` chọn cài unpacked. Token quyết định quyền truy cập; Origin chỉ chặn trang web. Fetch có CORS của trang web luôn mang Origin của trang (E8: `https://example.com`), nên bị chặn kể cả khi người dùng đã cấp quyền LNA. Trang khác port trên `127.0.0.1` (interrogate.md M2) có Origin `http://127.0.0.1:<port>`, cũng bị chặn. Request không có Origin (`<img>`, `<audio>` của trang web) không mang được header `Authorization`, nên chỉ đọc được `/v1/health`.
   - **Server trả CORS cho mọi Origin `chrome-extension://`**, gồm `Access-Control-Allow-Origin` (trả lại đúng Origin), `Allow-Headers: authorization, content-type`, `Allow-Methods` và `Max-Age`. Nhờ vậy extension **không cần host permission cho server**, dù URL do người dùng tự đặt (E8: `ext-nohp` gọi được cả 4 đích khi server trả CORS). **(Rework C1)** Hai điều kiện để extension đọc được response:
     - Mọi response gửi cho Origin `chrome-extension://` mang `Access-Control-Expose-Headers: X-Duration-S, Retry-After`. Thiếu header này, service worker không đọc được `X-Duration-S` của clip và `Retry-After` của 429 (E10a: `null`).
     - **Response lỗi cũng kèm CORS** (401, 403 do Host, 404, 429, 5xx), miễn là Origin là `chrome-extension://`. Thiếu CORS thì fetch ném `Failed to fetch`, và UI không phân biệt được "Token sai" với "Không kết nối được" (E10a). Origin khác vẫn nhận 403 không có CORS. **(Rework D1, N1)** Riêng lỗi 403 do Host chỉ đọc được trên `GET /v1/health`. Request có `Authorization` luôn qua preflight, và preflight bị 403 thì Chrome huỷ request dù 403 có CORS (E11: `voices` → `Failed to fetch`). Vì vậy 403 do Host trả body `{"error":"host_not_allowed","host":"<host:port>"}`, và extension luôn gọi health trước để lấy lý do này.
     - Về quyền: extension không cần xin quyền mỗi khi đổi URL, và **server không thêm cảnh báo quyền nào lúc cài** (Rework N4: content script YouTube vẫn sinh cảnh báo "Read and change your data on www.youtube.com", interrogate đo bằng `getPermissionWarningsByManifest` trên Chrome 159). Cũng theo phép đo đó, `host_permissions` `http://*/*` sinh cảnh báo "all websites", còn `optional_host_permissions` không thêm cảnh báo.
     - Chi phí: giá phải trả là mỗi URL mới tốn một preflight (E9), nên API gom việc poll về một URL (mục 2). Nếu S4 thấy preflight làm chậm rõ rệt khi server ở xa, phương án dự phòng là xin `optional_host_permissions` cho đúng origin server khi người dùng bấm "Lưu". Luật Origin ở trên vẫn đúng cho phương án đó, vì khi có host permission thì GET không mang Origin.
   - **Kiểm Host theo danh sách cho phép** (chống DNS rebinding). Chế độ local cho phép `127.0.0.1:<port>` và `localhost:<port>`. Chế độ mạng riêng và internet cho phép các tên trong cấu hình `YD_PUBLIC_URLS` (ví dụ `http://100.64.0.10:8765`, `https://myhost.tailnet-example.ts.net`, `https://dub.example.com`), **(Rework D1)** Danh sách Host chỉ gồm `host:port` của từng URL trong `YD_PUBLIC_URLS`, cộng hai Host loopback ở dưới. Địa chỉ bind không tự thêm gì vào danh sách: bind `0.0.0.0` không liệt kê IP nào, và bind một IP cụ thể cũng không tự thêm IP đó. Server không tự suy tên ngắn từ FQDN. Mỗi tên người dùng sẽ gõ, kể cả tên MagicDNS ngắn (`myhost`) và tên máy trong LAN, phải có một URL riêng trong `YD_PUBLIC_URLS`. Installer F12 ghi sẵn các tên này. Lúc khởi động, server in danh sách Host cho phép ra log. Một nguồn duy nhất cho danh sách giúp `--dry-run` của installer in đúng những gì server sẽ nhận (E11). Danh sách Host đọc từ một cấu hình, không có nhánh code riêng cho từng chế độ. **(Rework D1, N3)** `<port>` là cổng trong header Host, tức cổng người dùng gõ. Với Docker, đó là cổng publish ở host, không phải cổng trong container. **(Rework C3)** `127.0.0.1:<port>` và `localhost:<port>` luôn nằm trong danh sách, kể cả khi bind `0.0.0.0`. Docker local cần điều này: trong container server bind `0.0.0.0`, và Host nó nhận là `127.0.0.1:<port>` (E10c). Host loopback không mở thêm đường tấn công DNS rebinding, vì rebinding luôn mang tên miền của kẻ tấn công. **(Rework N1)** Khi so Host, cả hai phía cắt dấu chấm cuối (`myhost.tailnet-example.ts.net.` → `myhost.tailnet-example.ts.net`).
   - **Bỏ luật `Sec-Fetch-Site`** của bản đã duyệt. E8 cho thấy HTTP tới đích không phải loopback không mang `Sec-Fetch-*`, kể cả request của trang web, nên luật này không chặn được gì ở chế độ mạng riêng. Ở loopback, extension không có host permission gửi `cross-site` (E8, K3), nên luật cũ sẽ chặn nhầm chính extension. Origin cộng token đã phủ mọi ca mà luật cũ nhắm tới, gồm M2. Chỉ giữ một luật, đúng ở mọi chế độ.
   - **HTTP dạng rõ chỉ được dùng trong mạng riêng.** Trang cài đặt phân loại URL (mục 2, `ServerEndpoint`). `http://` tới loopback và tới các đích mạng riêng được chấp nhận. **(Rework C2)** Đích mạng riêng gồm: dải RFC 1918, `100.64.0.0/10`, link-local `169.254.0.0/16`, IPv6 ULA `fc00::/7` (gồm dải Tailscale `fd7a:115c:a1e0::/48`), link-local `fe80::/10`, tên một nhãn không có dấu chấm (tên MagicDNS dạng ngắn như `lap-330`, tên máy trong LAN), và tên có hậu tố `.ts.net`, `.local`, `.home.arpa`, `.lan`, `.internal`. Với HTTP tới IP Tailscale hoặc `*.ts.net`, lưu lượng đã được WireGuard mã hoá, nên UI không nhắc gì. Với các đích mạng riêng khác qua HTTP, UI ghi "nếu không đi qua Tailscale, token đi qua mạng dạng rõ". `http://` tới mọi đích khác bị từ chối với lời nhắn "Địa chỉ này không phải mạng riêng nên phải dùng HTTPS. Nếu server nằm trong mạng của bạn, hãy dùng IP hoặc tên MagicDNS". Server công bố ra ngoài loopback thì log cảnh báo tương tự lúc khởi động (F1, `YD_PUBLISHED`).

**Còn thiếu trong bản ý tưởng.**

1. Server chưa chạy hoặc đang nạp model (~19 s với Turbo fp32, E2). Mình chọn: "Chỉ phụ đề" chạy không cần server, vì dịch chạy trong extension. Chế độ lồng tiếng báo "server chưa chạy" hoặc "đang nạp model". Với server local, thông báo kèm lệnh khởi động. Với server ở máy khác, thông báo kèm URL đang dùng và lý do cụ thể: không kết nối được, sai token, hoặc HTTP bị từ chối (bổ sung). Quyết định này đảo lại được.
2. Ai đã pause: trạng thái cần trường `pausedBy: none | user | waitingForDub | ad`. Chỉ `waitingForDub` được tự chạy lại.
3. Quảng cáo: dừng giọng và nền khi player có `.ad-showing`. Bản mẫu chỉ suy `adOffset` từ chênh lệch duration ≥ 1 s (PSM §2), không phải bộ nhận diện quảng cáo.
4. Chuyển video SPA và Shorts: báo cáo reverse không mô tả. Shorts có player riêng và tự lặp. Cần PR riêng.
5. Lỗi phải hiện cho người dùng. Bản mẫu che lỗi TTS bằng đoạn im lặng (PSM §5).
6. Video đã có phụ đề tiếng Việt thủ công (E6 có ví dụ). Q5.
7. WSL: Chrome trên Windows gọi `127.0.0.1` vào server trong WSL2 phải nhờ localhost forwarding. Docker trên Windows cần `-p 127.0.0.1:port:port`. Chưa kiểm, thuộc S7.
8. Gỡ cài đặt: Hugging Face mặc định ghi vào `~/.cache/huggingface`. Server phải đặt `HF_HOME` trỏ vào thư mục dự án. Chưa kiểm SDK VieNeu có tôn trọng biến này không, thuộc S7.
9. Verify trên Chrome bản thương hiệu: theo plan-v1, Chrome 137 trở đi bỏ cờ `--load-extension`. Mình chưa kiểm lại. Lệnh verify dùng Chromium của Playwright. Edge kiểm tay.
10. Cập nhật cho bạn bè và nút "sao chép chẩn đoán". Q9.
11. **(Bổ sung) Server chọn được lật một phần `decisions.md:4`.** Dòng đó ghi "VieNeu chạy server local trên máy mỗi người dùng (không có server chung)". Ý mới của chủ dự án cho phép server ở máy khác và sau này một server host chung. Plan làm theo ý mới, nhưng `decisions.md` cần được sửa cho khớp (Q11).
12. **(Bổ sung) Các phần để sau, thiết kế không được chặn:**
    - **Ai được dùng server host và hạn mức.** Mọi quyết định truy cập đi qua `Principal` (điểm 7). Sau này thêm role và hạn mức tại cùng chỗ đó. Hàng đợi TTS đã khoá theo `(principal.id, sid)` từ v1 (mục 2), nên người này không ghi đè được hàng đợi của người kia.
    - **Đăng nhập tài khoản.** Chỉ thêm một loại credential. `/v1/health` đã trả `authModes` từ v1 để extension biết lúc nào hiện nút đăng nhập.
    - **Chọn máy thuê.** Không ảnh hưởng API. Rủi ro IP datacenter ghi ở rủi ro 1.
    - **Đổi URL mặc định sang server host.** Extension chỉ lưu URL khi người dùng tự đặt (`serverUrl: string | null`; `null` nghĩa là dùng hằng mặc định trong code). Bản phát hành đổi hằng mặc định thì người chưa tự đặt sẽ theo URL mới, còn người tự host vẫn giữ URL của mình.

**Nhánh "bỏ âm nền" là lật một quyết định đã chốt.** `decisions.md:11` ghi bản đầu có âm nền (tách local + cache theo video). S1 có thể khuyến nghị "bỏ", và Q2(c), Q3 cũng mở khả năng này. Plan không tự quyết. Nếu S1 ra "bỏ", báo cáo S1 phải kèm bằng chứng (tỉ lệ lỗi yt-dlp từ IP nhà, hoặc thời gian tách đo ở S3), và chủ dự án phải đồng ý sửa `decisions.md:11` trước khi F8/F9 bị gỡ khỏi kế hoạch.

**Danh sách spike sau khi sửa.**

| Spike | Sửa so với bản ý tưởng |
|---|---|
| S1 | Đổi câu hỏi từ "lấy được nguồn không" thành "yt-dlp bền đến đâu". Đo trên 20 video với IP nhà của chủ dự án: tỉ lệ thành công, 429, thời gian tải, có hay không Deno, track audio nào (video nhiều track). So với tabCapture chỉ để ghi nhận. Kết quả: âm nền v1 có, chỉ khi xem lại, hay bỏ (bỏ = lật `decisions.md:11`, xem trên). |
| S2 | Đây là phép quyết định làm hay không. Chạy trên Chrome và Edge thật, có đăng nhập. Đo hai nguồn: trong trang (chặn response timedtext của player, đọc player response) và server yt-dlp. Thêm `tlang=vi`, gộp cue ASR, SPA 5 video liên tiếp, Shorts. Thay fixture của R0 bằng response ghi từ trình duyệt thật nếu có. |
| S3 | Thêm v3 Nano. Thêm chỉ số "TTS + tách + Chrome 1080p cùng lúc", và so hai chính sách ưu tiên CPU. Cần danh sách máy thật (Q1). |
| S4 | Thêm: Alt+D và phím thay thế, Host/Origin/token, ba đường phát audio, LNA trên Chrome và Edge. **Bổ sung:** gọi server qua IP LAN, Tailscale HTTP (IP 100.x và tên MagicDNS), Tailscale HTTPS (`tailscale serve`) và tên miền HTTPS, từ một máy thứ hai thật. Mỗi đích đo LNA, CORS và preflight, có và không host permission (kể cả `optional_host_permissions` cấp lúc chạy), và mixed content. E8/E9 đã đo trước một phần trên Chrome for Testing 159 headless cùng máy. |
| S5 | Giữ, thêm `pausedBy` và `epoch`. |
| S6 | Thêm batch gtx nối bằng `\n` (E7 đã cho 100 dòng đúng thứ tự), ngưỡng 429, JSON schema có id cho AI. |
| **S7 (mới)** | Cài và gỡ trên macOS ARM, Windows, WSL, Linux, Docker CPU. Bản ý tưởng có rủi ro 7 nhưng chưa có spike. Chờ S3 vì cần biết tổ hợp model. |

**Trả lời câu hỏi về Google Translate.** Mặc định gọi `translate.googleapis.com/translate_a/single?client=gtx`, giống bản mẫu (BC §4). Endpoint này không cần key và không trả phí (E7), nhưng không chính thức nên không có SLA, có thể bị 429 hoặc chặn. Nếu S6 thấy 429 thường xuyên, phương án dự phòng là Cloud Translation Basic. Phương án này cần key và billing. Theo plan-v1, 500.000 ký tự đầu mỗi tháng miễn phí, sau đó 20 USD mỗi triệu ký tự; mình chưa kiểm lại giá. Khi dịch lỗi, extension hiện thông báo trên player kèm lý do cụ thể, ví dụ "Google tạm giới hạn (429), thử lại sau 30 giây" hoặc "AI: HTTP 401, key sai". Extension tự backoff và không bao giờ phát im lặng thay cho câu lỗi.

### 2. Kiến trúc

```
Tab YouTube
 ├─ main-world.js (MAIN world): đọc player response, chặn response timedtext của player
 ├─ content.js (isolated): nút player, overlay phụ đề, Scheduler (state machine),
 │     phát TTS + nền (đường phát do S4 chốt), khớp nhịp, âm lượng
 │        │ chrome.runtime messaging (chỉ lệnh điều khiển và clip nhỏ)
 ├─ service worker: gọi server tại ServerEndpoint.url, gọi dịch (gtx / kiểu OpenAI),
 │     cache bản dịch (IndexedDB), chrome.commands, settings
 └─ popup + trang cài đặt: chế độ, giọng, provider, key, âm lượng, kiểu phụ đề,
       URL server (mặc định local) + token
            │ HTTP(S) tới URL người dùng chọn: Bearer (chính) + Origin-nếu-có + Host theo danh sách
            │ server trả CORS cho chrome-extension://*, extension không cần host permission
Server (Python, FastAPI/uvicorn). Chạy được ở ba chỗ, cùng một bản build:
   local:     bind 127.0.0.1 (mặc định). Docker local: trong container bind 0.0.0.0,
              publish -p 127.0.0.1:<port>:<port>, YD_PUBLISHED=loopback (Rework C3, E10c)
   mạng riêng: bind IP LAN / IP Tailscale / 0.0.0.0, hoặc 127.0.0.1 sau `tailscale serve` (HTTPS)
   internet:  bind 127.0.0.1 sau reverse proxy TLS (ví dụ Caddy) có tên miền
 ├─ Auth: credential → Principal{id, role} (v1: token; sau: session tài khoản)
 ├─ TTS worker: model nạp lúc khởi động (F1), một stream, hàng đợi theo hạn phát dueS (F2),
 │     hàng đợi khoá theo (principal, sid)
 ├─ Source fetcher: nhận videoId, tự lấy audio và phụ đề dự phòng bằng yt-dlp, phiên bản ghim,
 │     có lệnh cập nhật. Chạy ở máy thuê thì gặp rủi ro IP datacenter (mục 1)
 ├─ Separation worker: chính sách ưu tiên CPU do S3 chọn, giới hạn luồng, chia đoạn 30 s
 └─ Cache manager: <data_dir>/{models,clips,bg,src,captions}, LRU theo lần dùng cuối, trần dung lượng.
       Khoá theo nội dung hoặc videoId, dùng chung cho mọi principal
```

Content script không gọi thẳng server. Interrogate đo trên Chromium 160 thấy fetch từ content script tới loopback bị chặn, còn service worker và iframe extension gọi được mà không bị hỏi quyền (interrogate.md N4). E8 cho cùng kết quả với IP LAN, IP Tailscale và tên MagicDNS: khi chưa cấp quyền LNA, content script bị chặn với cả 4 đích, còn service worker thì không bị LNA hỏi quyền. **(Rework N5)** Sau khi cấp quyền `local-network-access`, content script gọi được 3 đích IP nhưng mang Origin của trang, nên luật Origin vẫn chặn. Interrogate đo trên `https://example.com` và thấy `Origin: https://example.com`; trên YouTube thì Origin sẽ là `https://www.youtube.com` (suy ra, chưa đo). Quyết định "content script không gọi thẳng server" không đổi.

**Nơi chạy từng việc:**

| Việc | Nơi chạy | Lý do |
|---|---|---|
| Lấy phụ đề | MAIN world trước, server yt-dlp dự phòng | Cần ngữ cảnh trang. E3/E4 cho thấy ngữ cảnh trang chưa chắc đủ |
| Gộp cue thành câu | Extension | Dữ liệu thuần, test bằng fixture |
| Dịch | Service worker | "Chỉ phụ đề" không cần server. Key lưu trong `chrome.storage.local` |
| TTS, lấy audio nguồn, tách nền, cache audio | Server | |
| Quyết định phát, pause, đổi tốc độ | Content script | Chỉ một nơi ra quyết định |

**Mô hình dữ liệu (chốt ở R0, trước mọi logic):**

- `CaptionTrack{videoId, lang, kind: manual|asr, source: page|server}` → `Cue{id, startS, endS, text}[]`. Event json3 chỉ chứa xuống dòng bị bỏ khi chuyển thành `Cue` (E6: 583/1167 event). `startS = tStartMs/1000`. **`endS = min(tStartMs + dDurationMs, tStartMs của cue có chữ kế tiếp)/1000`**: cue ASR cuộn và chồng lên nhau (E6, `m4.out`: 555/583 cặp), nên dùng thẳng `dDurationMs` sẽ cho hai câu cùng hiện một lúc. Cue thủ công gần như không chồng nên quy tắc này không đổi chúng. Một chỗ duy nhất làm phép chuyển này (R0 khai báo, F3a và F3 dùng chung bộ fixture kiểm).
- → `Segment{id, startS, endS, cueIds, sourceText}`: câu sau khi gộp.
- → `Translation{segmentId, provider, model, text}`.
- → `Clip{id = sha256(modelRev, voice, normText), durationS}`. Id theo nội dung nên dùng lại được sau khi tua, miễn là đúng bản dịch và giọng.
- `BgTrackKey = videoId + audioFormatId + sepModelRev`. Video nhiều audio track cho nền khác nhau. **(Bổ sung) Key này do server tính.** Extension chỉ gửi `videoId`, kèm `audioTrackId` tuỳ chọn đọc từ player response. Server chọn format, tính `trackKey` và trả trong manifest. Extension không biết `audioFormatId` và `sepModelRev`, và server ở xa có thể đổi model tách mà extension không phải biết.
- **(Bổ sung) `ServerEndpoint{url, kind: local | private | public}`**: phân loại một lần ở extension khi người dùng lưu URL. **(Rework C2, N1)** Phân loại chạy trên `hostname` của WHATWG `URL` (nên `http://0x7f.1` đã thành `127.0.0.1`), sau khi cắt dấu chấm cuối; URL lưu lại là `origin` đã chuẩn hoá. `local` gồm `127.0.0.0/8` và `localhost`. `[::1]` bị từ chối kèm gợi ý dùng `http://127.0.0.1:<port>`, vì server mặc định chỉ nghe `127.0.0.1` (interrogate: `[::1]` cho `Failed to fetch`). `private` gồm RFC 1918, `100.64.0.0/10`, `169.254.0.0/16`, `fc00::/7`, `fe80::/10`, tên một nhãn, và hậu tố `.ts.net`, `.local`, `.home.arpa`, `.lan`, `.internal` (mục 1 điểm 7). Mọi đích khác là `public`, và `public` bắt buộc dùng `https://`. Luật này đã chạy thử trên 26 URL (E10b). UI (nhắc HTTP dạng rõ, nội dung thông báo lỗi) và phần chẩn đoán chỉ đọc `kind`, không tự phân tích lại URL. Cài đặt lưu `serverUrl: string | null`; `null` nghĩa là dùng hằng `DEFAULT_SERVER_URL` (v1: `http://127.0.0.1:8765`; mình chọn port này, đổi được, không cần hỏi).
- **(Bổ sung) `Principal{id, role: owner | user}`** ở server: kết quả duy nhất của bước giải credential. v1 chỉ có token và token cho `owner`. Endpoint chỉ đọc `Principal`, không bao giờ đọc thẳng loại credential.
- `PlaybackState{mode: off|subsOnly|dub, epoch, pausedBy: none|user|waitingForDub|ad, userRate, appliedRate}`. Tua, đổi video hay đổi cài đặt đều tăng `epoch`. Clip mang epoch cũ bị bỏ. `appliedRate` là tốc độ extension tự đặt; nhờ trường này bản mới không cần marker `+0.001` của bản mẫu để nhận ra tốc độ tự đặt (PSM §7).

**API server v1** (bổ sung: viết lại đoạn mở đầu, thêm hai dòng, sửa bảy dòng). Mọi request phải có `Authorization: Bearer <credential>`, trừ `GET /v1/health`, preflight `OPTIONS`, và URL ký của đường phát C nếu S4 chọn C. Mọi request, kể cả các ngoại lệ, đều qua kiểm Host theo danh sách và kiểm Origin nếu có (mục 1, điểm 7). Không còn luật `Sec-Fetch-Site`. **(Rework C1)** Mọi response cho Origin `chrome-extension://`, kể cả response lỗi, mang `Access-Control-Allow-Origin` và `Access-Control-Expose-Headers: X-Duration-S, Retry-After`. Endpoint nào thêm header mà extension cần đọc thì thêm tên header vào danh sách Expose trong cùng PR. API giống nhau ở mọi chế độ local, mạng riêng và internet. Đăng nhập tài khoản về sau chỉ thêm loại credential và có thể thêm endpoint đăng nhập riêng; endpoint cũ không đổi shape.

| Endpoint | Ý nghĩa | PR |
|---|---|---|
| `OPTIONS *` | Preflight. Origin `chrome-extension://*` nhận `204` kèm CORS (`Allow-Origin` trả lại đúng Origin, `Allow-Headers: authorization, content-type`, `Allow-Methods`, `Max-Age: 7200`; theo tài liệu, Chromium giới hạn ở 2 giờ, chưa đo). Origin khác nhận `403`, không có header CORS. **(Bổ sung)** **(Rework C1)** Response thật (không phải preflight) cho `chrome-extension://*` mang thêm `Access-Control-Expose-Headers: X-Duration-S, Retry-After`, kể cả khi là 401/403/404/429/5xx. | R0 (stub), F1 |
| `GET /v1/health` | `{version, state: loading|ready|error, ttsModel, sepModel|null, ytdlpVersion, authModes: ["token"]}`. **Không cần token.** Không trả token, đường dẫn hay dữ liệu người dùng. **(Bổ sung)** `authModes` cho extension biết server nhận loại credential nào; sau này thêm `"account"` kèm `loginUrl` mà không đổi trường cũ. | R0 (stub), F1 |
| `GET /v1/voices` | `[{id, name, region, gender}]` | F1 |
| `GET /v1/config`, `PUT /v1/config {cacheLimitBytes}` | Cấu hình. **(Bổ sung)** `PUT` đòi `role: owner`; v1 token là owner nên hành vi không đổi. Người dùng tài khoản về sau nhận `403`. | F1 (trần cache có hiệu lực ở F10) |
| `PUT /v1/sessions/{sid}/tts-queue` | Body `{epoch, playheadS, items:[{clipId, text, voice, dueS}]}`. Khai báo cả tập mong muốn, gọi lại nhiều lần vẫn an toàn. Server bỏ item không còn trong tập hoặc thuộc epoch cũ, rồi xếp theo `dueS`. Service worker chết thì gửi lại là đủ. **(Bổ sung)** Hàng đợi khoá theo `(principal.id, sid)`. | F2 |
| `GET /v1/sessions/{sid}/tts-queue` | **(Bổ sung)** `{epoch, items:[{clipId, state: queued|running|ready|error, durationS?, error?}]}`. Đây là URL poll duy nhất cho tiến độ TTS. Lý do: cache preflight tính theo URL (E9), nên poll từng `/v1/clips/{id}` qua server ở xa sẽ tốn thêm một round-trip cho mỗi clip. | F2 |
| `GET /v1/clips/{clipId}` | `200 audio/ogg` (Opus) + `X-Duration-S`, hoặc `202` khi đang sinh, hoặc `404`. Extension chỉ gọi khi `state: ready`. | F2 |
| `GET /v1/captions/{videoId}?lang=` | Nguồn phụ đề dự phòng qua yt-dlp. `200 Cue[]`, `404` khi không có track, `429` kèm `Retry-After` khi YouTube giới hạn. Kết quả cache trên đĩa. | **F3a** |
| `PUT /v1/bg/{videoId}` | **(Bổ sung: đổi key)** `{playheadS, audioTrackId?}`. Giống dubflow, extension chỉ gửi `videoId`; server tự lấy audio, tính `trackKey` và trả `{trackKey}`. Bảo đảm job tách đang chạy, ưu tiên đoạn quanh playhead. Gọi lại khi tua. | F8 |
| `GET /v1/bg/{trackKey}/manifest` | `{segmentS: 30, durationS, ready:[i…], state, error?}`. `error` dùng mã cố định, ví dụ `source_blocked` khi YouTube chặn IP server, để UI hiện lý do cụ thể. | F8 |
| `GET /v1/bg/{trackKey}/seg/{i}` | Audio nền của một đoạn | F8 |
| `GET /v1/cache`, `DELETE /v1/cache/{key}` | Xem và xoá cache. **(Bổ sung)** `DELETE` đòi `role: owner`. | F10 |

Tiến độ lấy bằng polling mỗi ~1 s qua service worker, mỗi lượt gọi một URL (`GET tts-queue` và `manifest`). Server không giữ trạng thái gắn với kết nối, nên service worker dừng sau 30 s rảnh cũng không mất job, và server ở xa không phải giữ kết nối mở. S4 có thể đổi sang WebSocket nếu polling không đủ.

Server bọc SDK `vieneu` trực tiếp thay vì chạy server `apps/openai_speech.py` có sẵn. Server có sẵn có một hàng đợi nhỏ và trả 429 khi vượt hàng đợi đó (E2, dòng 385). Nhưng nó không xếp theo hạn phát, không huỷ theo epoch, và không cache theo nội dung. Đây là suy luận từ danh sách endpoint, chưa đọc code của server đó.

Đường phát audio do S4 chọn trong ba phương án. Phần bổ sung ghi thêm kết quả E8 cho server không ở loopback:
- (A) Service worker fetch rồi gửi base64 qua message, content script phát bằng WebAudio. **E8: service worker gọi được cả 4 đích HTTP** (loopback, IP LAN, IP Tailscale, tên MagicDNS), và gọi được HTTPS. Đây là đường duy nhất trong ba đường chạy được với mọi loại URL server đã thử. **Mặc định đề xuất là A.** S4 đo độ trễ và chi phí base64 cho đoạn nền 30 s.
- (B) Iframe trang extension (`web_accessible_resources`) fetch thẳng server và phát, đồng bộ với content script qua postMessage. **E8: iframe nhúng trong trang HTTPS không gọi được `http://<tên máy>`** (tên MagicDNS bị chặn, inferred là mixed content). Nó chỉ gọi được HTTP tới IP literal, hoặc tới HTTPS. Nếu chọn B thì server mạng riêng phải dùng IP hoặc HTTPS.
- (C) `<audio src>` đặt trong iframe extension. Phần tử `<audio>` không gửi được header `Authorization` (interrogate.md N5). E8 thấy nó còn không có Origin, và với `http://<tên máy>` thì lỗi giống B. Đặt trong trang YouTube thì bị LNA chặn (N4, E8). Nếu S4 vẫn chọn C, ngoại lệ duy nhất cho Bearer là `GET /v1/clips/{id}` và `GET /v1/bg/.../seg/{i}` kèm `?exp=&sig=`. **(Bổ sung) `sig` do server cấp**, tính bằng `HMAC(serverSecret, principal.id | path | exp)`, hết hạn sau 10 phút, và trả trong `GET tts-queue` và `manifest` dưới trường `url`. Bản đã duyệt dùng `HMAC(token, …)` do extension tự tính. Cách đó hỏng khi có đăng nhập tài khoản, vì extension không giữ được khoá chung với server.

### 3. Requirement, mỗi dòng là một PR

**Thứ tự merge:** R0 → {S1, S2, S3, S4, S5, S6} → S7 → F1 → F1b → F2 → F3a → F3 → F4 → F5 → F6 → F7 → F8 → F9 → F10 → F11 → F12. (Không đổi so với vòng 2; vòng 3 chỉ sửa các cạnh phụ thuộc cho khớp. Bản bổ sung không thêm PR và không đổi cạnh nào: "server chọn được" nằm gọn trong phạm vi file của R0, F1, F1b, F2, F5, F8, F12.)

**Đồ thị phụ thuộc:**
- R0 tách nhánh từ `main`. Mọi PR khác chờ R0.
- S1, S3, S6 không cần extension, chỉ cần cấu trúc thư mục của R0. Chạy song song được.
- S2, S4, S5 cần harness extension của R0. Chạy song song với nhau và với S1, S3, S6.
- **S7 chờ S3**, vì dung lượng tải và cài phụ thuộc tổ hợp model S3 chọn. S7 không chạy song song với S3.
- Mỗi F chờ spike ghi trong mục của nó. Nếu S2 cho kết quả dưới ngưỡng (Q4), dừng mọi F.
- **Mọi PR extension gọi server đều chờ F1b** (chỉ F1b gắn Bearer). F3 và F5 ghi F1b trực tiếp; F4, F6, F7, F9, F11 kế thừa qua F3/F5.
- F7 chờ thêm câu trả lời Q6.

```
R0 → mọi PR.

Spike → F (mỗi F chờ đúng spike ghi ở dòng "Phụ thuộc"):
  S3 → S7      S3, S4, S7 → F1     S3 → F2       S1, S2 → F3a    S2 → F3, F11
  S6 → F4      S4, Q7 → F5         S5 → F6, F9   Q6 → F7         S1, S3 → F8    S7 → F12

PR → PR:
  F1 ──► F1b ──► F3 ──► F4 ──► F5 ──► F6 ──┬──► F7
  F1 ──► F3a ──► F3      F1b ──► F5        ├──► F9
  F1 ──► F2 ──► F6                          └──► F11
         F2 ──► F8 ──► F9
         F2, F8 ──► F10
         F2, F8 ──► F12
```

**File mỗi PR được chạm:**

| Loại PR | Được sửa |
|---|---|
| R0 | toàn repo |
| Spike Sx | `spikes/Sx/**` (code thử, không ship) và `docs/spikes/Sx.md` (báo cáo) |
| S2 (thêm) | `extension/test/fixtures/captions/**`, `.claude/skills/verify/fixtures/**`: thay fixture phụ đề bằng response ghi từ trình duyệt thật |
| F-server (F1, F2, F3a, F8, F10) | `server/**` |
| F-extension (F1b, F3–F7, F9, F11) | `extension/**` |
| F1b (thêm) | `.claude/skills/verify/features/popup-health.md` của R0: đổi sang kịch bản ghép cặp |
| F3 (thêm) | `extension/test/fixtures/captions/**`, `.claude/skills/verify/fixtures/**` |
| F12 installer | `install/**`, `README.md` |
| Mọi F | thêm `.claude/skills/verify/features/<feature>.md` của tính năng mình |

**Quy tắc xác minh (playbook bước 4).** Một F chỉ xong khi đủ ba ô, ô nào không áp dụng thì ghi N/A kèm lý do:
- **unit**: test hành vi trong CI.
- **live**: chạy kịch bản bằng skill `verify`, có điều kiện đạt. Chạy trên trang fixture trong CI. Tính năng dính tới YouTube thật thêm một lượt bằng profile có giao diện trên máy người dùng, vì E3/E4 cho thấy Chromium tự động không có phụ đề. **(Bổ sung, K1)** CI chạy server với TTS giả (`YD_TTS=fake`, F1 làm trong `server/**`) và không tải model. Các ô live và perf cần model thật thì chạy trên máy người dùng, như các ô perf vốn đã ghi "trên máy CPU của S3".
- **perf**: chỉ số, cách đo, baseline, và ngưỡng tính là fail.

Spike xong khi báo cáo có đủ số đo và khuyến nghị nêu trong cột tiêu chí. PR đổi tương tác chờ chủ dự án duyệt trước khi merge: **F1b, F4, F5, F6, F7, F9, F11**.

#### R0 và spike

| ID | Tiêu đề PR | Mô tả | Tiêu chí xong đo được | Phụ thuộc |
|---|---|---|---|---|
| R0 | `chore(repo): khung extension + server + skill verify` | Monorepo: `extension/` (TypeScript, MV3, esbuild), `server/` (Python, uv, FastAPI, `/v1/health` stub), CI lint + unit. Khai báo type cho mô hình dữ liệu ở mục 2. `.claude/skills/verify/` sinh theo `pstack-create-verification-skill`: Launch (server stub + Playwright Chromium nạp extension unpacked + trang fixture giả lập player YouTube), Doctor, Drive, Evidence, Cleanup. Feature map ban đầu: `popup-health`, `player-button`, `server-health`. **Nguồn fixture ban đầu:** (1) `subs.en.json3` của `dQw4w9WgXcQ` (8325 byte, 61 cue) và `s_iG9CE55wbtY.en-orig.json3` (ASR, 1167 event, 584 có chữ), lấy từ `prototypes/p5-ytdlp/` của run plan cũ `run-1796971328477029220` (bổ sung: nếu workspace đó đã bị dọn, tải lại bằng lệnh yt-dlp của E5); (2) một file json3 tổng hợp nhỏ cho ca biên: cue chồng nhau, event chỉ có `"\n"`, track rỗng 0 byte (giống E3). Nếu repo để public, chỉ dùng (2). S2 và F3 được thay fixture sau. **(Bổ sung)** Extension đọc URL server qua `ServerEndpoint`, mặc định `DEFAULT_SERVER_URL` local. Manifest **không khai báo host permission cho server**. Stub `/v1/health` trả CORS cho `chrome-extension://*` và `OPTIONS` như bảng API, nên popup gọi được mà không cần quyền (E8). Cách này giải K3 theo hướng khác đề xuất của interrogate: không thêm `host_permissions` loopback mà bỏ luật `Sec-Fetch-Site` (mục 1 điểm 7). Launch của skill `verify` nhận cờ `--server-url` để các PR sau chạy cùng kịch bản với server ở địa chỉ khác loopback, và đọc token từ thư mục dữ liệu của server (K2). **(Bổ sung, K4)** R0 khai báo chỗ đặt và PR tạo các fixture: "video chuẩn 10 phút" là trang fixture dùng track ASR `s_iG9CE55wbtY` cắt 10 phút đầu, do R0 tạo và F6, F7 dùng (repo public thì thay bằng json3 tổng hợp dài 10 phút); "file audio cục bộ 3 phút" do F8 tạo dưới `server/tests/fixtures/`; "3 track fixture" do F10 tạo trong cùng thư mục. | `scripts/verify` từ checkout sạch: server lên ở 127.0.0.1, popup hiện "Server: OK", nút xuất hiện đúng một lần trên trang fixture, trang fixture trả đúng 61 cue cho `dQw4w9WgXcQ`, ảnh chụp nằm trong `verify-evidence/`. **(Bổ sung)** Log của stub cho thấy request `/v1/health` của popup mang Origin `chrome-extension://`, và manifest không có `host_permissions` nào trỏ tới server. Cleanup chỉ kill PID mình tạo, bằng chứng còn sau cleanup. CI xanh. README của skill ghi rõ: Edge và YouTube thật kiểm tay. | — |
| S1 | `docs(spike): S1 độ bền nguồn audio yt-dlp` | 20 video (gồm 1 video tự đăng 10 phút có 2 audio track), chạy từ máy nhà của chủ dự án. Có và không Deno, không cookie. Kịch bản bật ở phút 6 rồi tua về phút 2. tabCapture chỉ làm đối chứng. | Bảng 20 dòng: thành công/lỗi, lý do (403, 429, bot-check), giây đến khi có đủ file, đúng track không, offset so với hình (ms). Số request liên tiếp trước khi gặp 429. Khuyến nghị: nền v1 có / chỉ khi xem lại / bỏ. Nếu "bỏ", báo cáo ghi rõ là đề xuất lật `decisions.md:11` kèm bằng chứng. | R0 |
| S2 | `docs(spike): S2 phụ đề trước playhead` | 15 video kênh khác (manual, ASR, nhiều ngôn ngữ, có `vi`, không phụ đề, Shorts) trên Chrome và Edge thật, đăng nhập và không đăng nhập. Hai nguồn: trong trang và server yt-dlp. Thử `tlang=vi`. SPA 5 video liên tiếp. Prototype gộp cue ASR. Kiểm ba giả thuyết 0 byte của E3/E4. Thay fixture của R0 bằng response ghi từ trình duyệt thật. | Mỗi video × nguồn có một nhãn: đọc được / không có track / có track nhưng lỗi (0 byte, 403, 429). Có cue của phút kế tiếp trước khi phát tới không. Lệch timestamp sau tua (ms). Số cue có chữ và số segment sau gộp (baseline gộp: E6, 584 cue có chữ, trung vị 3,52 s). Thời gian tới cue đầu tiên của từng nguồn, p50/p95. **Quyết định làm hay không** theo ngưỡng Q4. | R0 |
| S3 | `docs(spike): S3 model TTS và tách nền trên máy đích` | Máy CPU yếu nhất và Mac đích (Q1). TTS: v3 Turbo fp32/int8, v3 Nano, 0.3B, 0.5B, ghi giấy phép từng artifact. Tách: Demucs CPU, MDX-Net ONNX, demucs-mlx trên Mac. Chạy riêng, rồi chạy cùng nhau trong lúc Chrome phát 1080p, với hai chính sách: ưu tiên TTS tuyệt đối, và song song có giới hạn luồng. 30 câu thật và 1 file 10 phút. Áp `pstack-benchmark-checklist`. | Mỗi tổ hợp: giây nạp, TTFA p50/p95, RTF, RAM đỉnh, số lần và tổng giây video phải dừng trên đoạn thoại dày (mô phỏng lịch phát), giây đến đoạn nền đầu tiên, giây tách hết file, nhận xét nghe thử. Chọn model cho từng loại máy và chính sách ưu tiên CPU. **Đặt ngưỡng `maxTtfaIncrease`**: mức tăng TTFA p95 cho phép khi tách nền chạy cùng TTS so với TTS chạy riêng, lấy bằng mức tăng lớn nhất mà số lần dừng mô phỏng trên đoạn thoại dày vẫn bằng 0 với chính sách đã chọn. Nếu S3 không suy ra được, dùng 25% (đề xuất, chưa có số đo nào đứng sau). Các số này là baseline cho perf của F1, F2, F6, F8. | R0 |
| S4 | `docs(spike): S4 MV3 gọi server local và từ xa, vòng đời, phím tắt` | Extension unpacked trên Chrome và Edge gọi server thử. Kiểm LNA; header Host, Origin, `Sec-Fetch-Site` mà server nhận được theo từng ngữ cảnh gọi (service worker, iframe, content script, trang) và từng method; token. Service worker chết rồi sống lại giữa job hơn 60 s. Ba đường phát A/B/C với clip 200 KB và đoạn nền 30 s. Alt+D và các phím thay thế trên Windows, Linux, Mac. **(Bổ sung) Ma trận đích server**, với server chạy trên **máy thứ hai thật** chứ không phải chính máy đó như E8: (1) `127.0.0.1`; (2) IP LAN qua HTTP; (3) Tailscale qua HTTP, cả IP 100.x lẫn tên MagicDNS; (4) Tailscale HTTPS qua `tailscale serve`, ghi Host header mà server nhận sau proxy; (5) tên miền HTTPS sau reverse proxy. Mỗi đích chạy 4 biến thể manifest (không host permission; `host_permissions` loopback, ca K3; `optional_host_permissions` đã cấp bằng nút "Lưu" trên trang cài đặt; `optional_host_permissions` chưa cấp). Server bật CORS cho `chrome-extension://*`. Tái dùng harness `prototypes/p7-remote/` (E8/E9) và thêm Chrome bản thương hiệu và Edge chạy có giao diện. | Bảng trình duyệt × phiên bản × hệ điều hành × ngữ cảnh: có hỏi quyền không, header nào có mặt, lỗi gì, độ trễ phát (ms). Job tiếp tục đúng sau khi service worker khởi động lại, 3/3 lần. Chọn một đường phát. Bảng phím: phím nào được gán, phím nào bị bỏ (`shortcut ""`). **(Bổ sung)** Bảng đích × biến thể × ngữ cảnh với các cột: LNA có hỏi không, CORS và preflight (số `OPTIONS` trên mỗi request), mixed content (có bị chặn không), Origin và `Sec-Fetch-Site` nhận được, hộp thoại xin quyền có hiện không. Mỗi đích ghi thêm độ trễ phát p50/p95 của đường A và B, và chi phí preflight (ms) trên mỗi URL clip mới. **(Rework C1)** Thêm cột: service worker đọc được `X-Duration-S`, `Retry-After` của 429, và mã 401 (không phải `Failed to fetch`) hay không, với server trả CORS và Expose như F1. Hai kết luận phải ghi rõ: (a) giữ "CORS, không host permission" hay chuyển sang `optional_host_permissions`; (b) đường phát nào chạy được với cả 5 đích. Kết quả nào trái với E8/E9 thì ghi rõ khác ở đâu. | R0 |
| S5 | `docs(spike): S5 đồng bộ ba luồng bằng audio giả` | Prototype Scheduler với audio giả biết trước độ dài, response cố ý về trễ. Tua liên tục, pause khi đang chờ, 1,5×, đổi chất lượng, quảng cáo giữa video, SPA. | Câu cũ bị phát = 0. Tự chạy lại sau khi người dùng pause = 0. Lệch hình–giọng và hình–nền p95 (ms) trước và sau khi đổi tốc độ. Tốc độ và âm lượng trả về đúng khi tắt. Chốt state machine (`pausedBy`, `epoch`). Các số lệch là baseline cho perf của F6, F9. | R0 |
| S6 | `docs(spike): S6 dịch theo batch` | Transcript thật 20 phút (~300 segment). gtx với batch 1/10/50/100 dòng nối `\n`. Một API kiểu OpenAI với JSON schema có id. | Số request trước khi gặp 429. Độ trễ p50/p95 mỗi batch. Số segment thiếu, trùng, sai thứ tự (mục tiêu 0 khi có kiểm id). Cỡ batch, chính sách backoff, mẫu thông báo lỗi. Các số này là baseline cho perf của F4. | R0 |
| S7 | `docs(spike): S7 cài, gỡ, dung lượng` | Cài sạch trên macOS ARM, Windows, WSL, Linux, Docker CPU. `HF_HOME` và cache về thư mục dự án. Gỡ rồi kiểm tra file sót. WSL forwarding và Docker gọi được từ trình duyệt Windows. **(Rework N2)** WSL khi Tailscale cài trên Windows: không có lệnh `tailscale` trong WSL, chỉ có `/mnt/c/Program Files/Tailscale/tailscale.exe` (interrogate N2). Ghi lệnh nào đọc được IP và tên MagicDNS. | Dung lượng tải và trên đĩa theo tổ hợp model của S3. Phút cài. Sau khi gỡ, diff danh sách file ngoài thư mục dự án rỗng, `~/.cache/huggingface` không đổi. | R0, S3 |

#### PR tính năng

Ghi chú chung cho ô perf: "baseline S3" nghĩa là số S3 đo cho đúng model và đúng máy đó. Ngưỡng fail ghi "đề xuất" là số mình đặt khi chưa có baseline; PR đó lập baseline đầu tiên.

**F1** `feat(server): API lõi, xác thực truy cập, thư mục dữ liệu`
- Phụ thuộc: R0, S3, S4, S7.
- File: `server/**`.
- Thay đổi: **(Bổ sung)** Địa chỉ bind lấy từ cấu hình `YD_BIND`, mặc định `127.0.0.1`. Có thể đặt IP LAN, IP Tailscale hoặc `0.0.0.0`. `YD_PUBLIC_URLS` liệt kê các URL người dùng sẽ gõ (IP, tên MagicDNS, tên miền sau `tailscale serve` hoặc reverse proxy). **(Rework D1)** Danh sách Host cho phép chỉ lấy từ `YD_PUBLIC_URLS`, luôn kèm `127.0.0.1:<port>` và `localhost:<port>`, so sau khi cắt dấu chấm cuối (Rework C3, N1). `YD_BIND` không đóng góp gì vào danh sách: bind `0.0.0.0` mà không đặt `YD_PUBLIC_URLS` thì chỉ Host loopback được nhận (E11, server C). Server không tự suy tên ngắn. Tên MagicDNS ngắn và tên máy phải nằm trong `YD_PUBLIC_URLS`, và installer F12 ghi sẵn chúng. Dòng log khởi động in danh sách Host cho phép, để người tự đặt `YD_PUBLIC_URLS` thấy ngay tên nào còn thiếu. **(Rework C3)** Cảnh báo "đang mở cho máy khác, token là lớp bảo vệ duy nhất" không suy từ `YD_BIND` mà từ `YD_PUBLISHED=loopback|network`. Khi không đặt, `YD_PUBLISHED` suy từ bind: bind loopback → `loopback`, còn lại → `network`. Image Docker đặt `YD_BIND=0.0.0.0`, và installer F12 đặt `YD_PUBLISHED=loopback` khi chỉ publish `-p 127.0.0.1:` (E10c: trong container phải bind `0.0.0.0` thì Docker local mới gọi được). Lớp xác thực theo mục 1, điểm 7, viết thành một middleware cho mọi chế độ:
  - Giải `Authorization: Bearer` thành `Principal`. Bắt buộc với mọi endpoint, trừ `GET /v1/health` và `OPTIONS`.
  - Host phải nằm trong danh sách cho phép. **(Rework D1, N1)** Sai Host thì trả 403 với body `{"error":"host_not_allowed","host":"<host:port>"}`, kèm CORS khi Origin là `chrome-extension://`.
  - Origin chỉ kiểm khi có, và chấp nhận mọi `chrome-extension://`.
  - Trả CORS cho `chrome-extension://*`. **(Rework C1)** CORS gắn ở tầng ngoài cùng của middleware, nên mọi response cho Origin `chrome-extension://`, kể cả 401, 403 do Host, 404, 429 và lỗi 5xx, đều mang `Access-Control-Allow-Origin` và `Access-Control-Expose-Headers: X-Duration-S, Retry-After`. **(Rework N2 của vòng 2)** CORS là một ASGI wrapper bọc ngoài cả app, không phải middleware khai báo trong app. Lý do: `ServerErrorMiddleware` của Starlette nằm ngoài mọi middleware của app, nên exception không bắt được thành 500 không có CORS (interrogate vòng 2, N2: fastapi 0.167, starlette 1.10; mình chưa chạy lại).
  - **Không có luật `Sec-Fetch-Site`.**
  - **Token sinh lần đầu khởi động** (K2), lưu trong thư mục dữ liệu và in ra log; các lần khởi động sau đọc lại token cũ.
  - `YD_TTS=fake` thay model bằng TTS giả để CI chạy (K1).
  - **Nạp model TTS S3 chọn lúc khởi động, trong nền**: `/v1/health` trả `loading` rồi `ready` hoặc `error`, kèm `authModes: ["token"]`.
  - Endpoint: `/v1/health`, `/v1/voices` (đọc từ model đã nạp), `/v1/config` (`PUT` đòi `role: owner`).
  - Thư mục dữ liệu theo hệ điều hành.
  - `/v1/health` vẫn giữ các trường của stub R0, chỉ thêm `authModes`, nên popup `popup-health` của R0 không đổi hành vi.
- Kết quả nhìn thấy: `curl` không token vẫn đọc được `/v1/health`. `curl` có token nhận danh sách giọng, qua `127.0.0.1` lẫn qua IP LAN khi `YD_BIND=0.0.0.0` và `YD_PUBLIC_URLS` chứa `http://<IP LAN>:<port>` (Rework D1: thiếu `YD_PUBLIC_URLS` thì qua IP LAN nhận 403 `host_not_allowed`, E11). Mọi endpoint khác thiếu token bị từ chối.
- Unit (model thay bằng fake ở ranh giới SDK): `/v1/voices` thiếu token → 401. Sai token → 401. **`GET /v1/health` không token → 200**; `/v1/health` với Origin `https://www.youtube.com` → 403. Host lạ (ví dụ `evil.test:<port>`) → 403. Origin `https://www.youtube.com` → 403. Origin `http://127.0.0.1:<port khác>` + token đúng → 403 (thay ca `same-site` của M2). Origin `chrome-extension://aaaa…` và `chrome-extension://bbbb…` (hai id bất kỳ) + token đúng → 200, response có `Access-Control-Allow-Origin` trả lại đúng Origin; cùng Origin đó thiếu token → 401. **Không có Origin + token đúng → 200** (mô phỏng extension có host permission, B1, và `curl`). **(Bổ sung)** Origin `chrome-extension://…` + `Sec-Fetch-Site: cross-site` + token đúng → 200 (extension không có host permission gọi loopback, E8). `OPTIONS` từ `chrome-extension://…` → 204 kèm CORS; `OPTIONS` từ `https://www.youtube.com` → 403, không có CORS. Với `YD_BIND=0.0.0.0` và `YD_PUBLIC_URLS=https://dub.example.com`, Host `dub.example.com` → 200 và Host `127.0.0.1:<port>` → 200, còn Host `other.example.com` → 403. Token v1 giải ra `role: owner`; một principal giả `role: user` gọi `PUT /v1/config` → 403. Khởi động lần hai giữ nguyên token của lần đầu. **(Rework C1)** Origin `chrome-extension://…` + token đúng → 200 có `Access-Control-Expose-Headers` chứa `X-Duration-S` và `Retry-After`. Cùng Origin đó + thiếu token → 401 **vẫn có** `Access-Control-Allow-Origin` và Expose; Host lạ → 403 vẫn có CORS; một route giả trả 429 → có CORS và `Retry-After`; **(Rework N2 của vòng 2)** một route giả ném exception → 500 vẫn có CORS. Origin `https://www.youtube.com` → 403 **không** có CORS. **(Rework C3, N1)** `YD_BIND=0.0.0.0` không kèm `YD_PUBLIC_URLS`: Host `127.0.0.1:<port>` → 200. Host `dub.example.com.` (có dấu chấm cuối) khớp `YD_PUBLIC_URLS=https://dub.example.com`. `YD_BIND=0.0.0.0` + `YD_PUBLISHED=loopback` → không log cảnh báo; `YD_BIND=0.0.0.0` không đặt `YD_PUBLISHED` → có cảnh báo; `YD_BIND=127.0.0.1` → không cảnh báo. **(Rework D1)** `YD_BIND=0.0.0.0` không kèm `YD_PUBLIC_URLS`: Host `10.0.0.20:<port>` → 403 với body `host_not_allowed` và có CORS khi Origin là `chrome-extension://`. `YD_PUBLIC_URLS=http://100.64.0.10:<port>,http://myhost.tailnet-example.ts.net:<port>,http://myhost:<port>`: cả ba Host → 200; Host `lap-330:<port>` → 403. Chỉ có FQDN `http://myhost.tailnet-example.ts.net:<port>` trong danh sách thì Host `myhost:<port>` → 403, tức server không tự suy tên ngắn. Log khởi động có dòng liệt kê đúng các Host cho phép. Fake model nạp chậm: `/v1/health` trả `loading` trước, `ready` sau; fake nạp lỗi → `error`.
- Live (bằng HTTP, không cần popup): skill `verify` khởi động server, chạy `curl` với từng tổ hợp header ở trên và kiểm mã trả về. Với `YD_BIND` mặc định, `ss -ltnp` (hoặc `lsof -iTCP -sTCP:LISTEN` trên Mac) chỉ thấy `127.0.0.1:<port>`. **(Bổ sung)** Chạy lại với `YD_BIND=0.0.0.0` và `YD_PUBLIC_URLS` chứa IP LAN của máy: `curl` có token qua IP LAN → 200, `curl` với Host không có trong danh sách → 403, log có dòng cảnh báo bind ra ngoài. **(Rework C1)** `curl -H 'Origin: chrome-extension://x'` không token → 401 và output `-i` có `access-control-allow-origin` cùng `access-control-expose-headers`. (`curl` chỉ kiểm header có mặt; việc extension đọc được header thì F1b và F2 kiểm trong trình duyệt.) Số giọng `/v1/voices` trả bằng số giọng mà SDK `vieneu` liệt kê cho model đã nạp, gọi trực tiếp trong cùng môi trường Python (tên hàm liệt kê giọng của SDK chưa kiểm). Không so với số thư mục trên HF: 25 thư mục `gguf/voices/` của Turbo (E1) không có bản tương ứng trong `onnx/`, `onnx_int8/` (interrogate.md M5).
- Perf: thời gian từ lúc chạy process tới khi `/v1/health` trả `state: loading` ≤ 2 s, đo bằng script `verify` trên máy CPU của S3. Thời gian tới `state: ready` (model thật do F1 nạp) ≤ giây nạp của S3 + 20%. Fail nếu vượt một trong hai. (Bổ sung) Middleware xác thực không phải đường nóng; chưa đặt ngưỡng riêng.

**F1b** `feat(extension): chọn server và ghép cặp trong trang cài đặt` (**chờ duyệt**)
- Phụ thuộc: F1.
- File: `extension/**`.
- Thay đổi: mục "Server" trong trang cài đặt và một popup tối thiểu.
  - **(Bổ sung)** Ô **URL server** thay cho ô port, mặc định `DEFAULT_SERVER_URL` (local), kèm nút "Dùng mặc định" để đưa `serverUrl` về `null`. Ô token, nút "Kiểm tra", trạng thái server.
  - Khi lưu, URL được phân loại thành `ServerEndpoint` (mục 2). `public` + `http://` bị từ chối với lời nhắn ở mục 1 điểm 7 (dùng HTTPS, hoặc dùng IP hay tên MagicDNS nếu server ở trong mạng của bạn). `private` + `http://` thì lưu được; nếu đích không phải IP Tailscale hay `*.ts.net` thì kèm dòng nhắc token có thể đi qua mạng dạng rõ. **(Rework C2)** Tên một nhãn (`lap-330`), `*.home.arpa`, `*.lan`, `*.internal`, ULA và link-local là `private`. `[::1]` bị từ chối kèm gợi ý `127.0.0.1`. URL lưu là `origin` đã cắt dấu chấm cuối (N1).
  - "Kiểm tra" gọi `/v1/health` (không token: server có trả lời không, model đã `ready` chưa, `authModes` là gì) rồi `/v1/voices` (có token: token có đúng không). **(Rework D1, N1)** Health trả 403 với `error: host_not_allowed` thì dừng ở đó và hiện "Server đang chạy nhưng không nhận tên `<host>`. Thêm `<URL>` vào `YD_PUBLIC_URLS` của server, hoặc dùng URL mà installer đã in ra." Không gọi tiếp `/v1/voices`, vì request có token sẽ chỉ ra `Failed to fetch` (E11).
  - Service worker là nơi duy nhất gọi server. Nó gắn Bearer vào mọi request trừ `/v1/health`, và không bao giờ gửi token tới URL khác URL đã lưu.
  - Đổi feature `popup-health` của R0 thành kịch bản ghép cặp. F3 và F5 phụ thuộc PR này.
- Kết quả nhìn thấy: dán URL và token server in ra, popup hiện "Server: OK", số giọng và loại server (máy này / mạng riêng / internet).
- Unit:
  - Token và URL lưu trong `chrome.storage.local`.
  - Mọi fetch tới server từ service worker có header `Authorization`, trừ `/v1/health`.
  - Server trả 401 thì UI hiện "Token sai, ghép cặp lại". **(Rework C1)** Fetch ném lỗi mạng (`TypeError`) thì UI hiện "Không kết nối được", không bao giờ hiện "Token sai". Hai nhánh này chỉ tách được khi server trả CORS trên 401 (F1). **(Rework N4 của vòng 2)** Khi lưu, token được cắt khoảng trắng hai đầu; còn ký tự ngoài ASCII in được (ZWSP, ngoặc cong, `…`) thì trang cài đặt từ chối với "Token có ký tự lạ, hãy dán lại", vì `fetch` ném `TypeError` trước khi gửi và UI sẽ báo nhầm "Không kết nối được" (interrogate vòng 2, N4).
  - Server không trả lời thì UI hiện "Không kết nối được tới <URL>". Riêng `kind: local` thì kèm lệnh khởi động.
  - **(Rework D1)** Health trả 403 `host_not_allowed` thì UI hiện thông báo "không nhận tên" kèm host, không hiện "Không kết nối được" hay "Token sai", và không gọi `/v1/voices`.
  - **(Bổ sung) Phân loại URL**: `http://127.0.0.1:8765` → local; `http://192.168.1.5:8765`, `http://100.64.0.10:8765`, `http://myhost.tailnet-example.ts.net:8765`, `https://myhost.tailnet-example.ts.net` → private; `https://dub.example.com` → public; `http://dub.example.com` và `http://8.8.8.8` → bị từ chối. **(Rework C2, N1)** Thêm đủ 26 ca của `prototypes/p8-rework/classify.out` (E10b), gồm: `http://lap-330:8765`, `http://myhost:8765`, `http://nas.home.arpa:8765`, `http://nas.lan:8765`, `http://box.internal:8765`, `http://[fd00::5]:8765`, `http://[fe80::1]:8765`, `http://169.254.10.20:8765` → private; `http://172.32.0.1:8765` và `http://[2001:db8::1]:8765` → bị từ chối; `http://[::1]:8765` → bị từ chối với gợi ý `127.0.0.1`; `http://0x7f.1:8765` → local; `http://myhost.tailnet-example.ts.net.:8765` → private, URL lưu không còn dấu chấm cuối.
  - `serverUrl: null` thì dùng hằng mặc định; đổi hằng thì URL dùng đổi theo, còn `serverUrl` đã đặt thì giữ nguyên.
  - Đổi URL thì request kế tiếp gửi tới URL mới, token không bị gửi tới URL cũ.
- Live:
  - Skill `verify` chạy server F1, mở trang cài đặt, nhập token, popup hiện "Server: OK" và số giọng bằng số `/v1/voices`. Nhập token sai thì hiện thông báo sai token. Ảnh chụp lưu vào `verify-evidence/`.
  - **(Bổ sung)** Chạy lại với server F1 ở `YD_BIND=0.0.0.0` và **(Rework D1)** `YD_PUBLIC_URLS=http://<IP LAN>:<port>`, và trang cài đặt trỏ tới IP LAN của máy chạy verify (`--server-url`). Popup hiện "Server: OK" với loại "mạng riêng". Log server cho thấy mọi request có Origin `chrome-extension://` và không request nào bị 403.
  - **(Rework C2)** Trỏ trang cài đặt tới tên máy một nhãn của máy chạy verify (`--server-url http://$(hostname):<port>`, server F1 với `YD_BIND=0.0.0.0` và `YD_PUBLIC_URLS` chứa tên đó). Trang cài đặt lưu được, popup hiện "Server: OK" với loại "mạng riêng". Ca này kiểm phía extension. Việc installer có ghi tên ngắn vào `YD_PUBLIC_URLS` hay không thì live F12 kiểm.
  - **(Rework D1)** Cùng server đó nhưng `YD_PUBLIC_URLS` chỉ có IP LAN, trang cài đặt trỏ tới `http://$(hostname):<port>`: popup hiện thông báo "không nhận tên" kèm host, không hiện "Không kết nối được".
  - **(Rework C1)** Với token sai, popup hiện "Token sai" chứ không phải "Không kết nối được". Tắt server thì hiện "Không kết nối được tới <URL>".
  - Nhập `http://example.com` thì trang cài đặt từ chối và không gửi request nào.
  - Manifest không có host permission cho server, và không hộp thoại xin quyền nào hiện ra.
- Perf: N/A. Ghép cặp là thao tác một lần, không nằm trên đường phát.

**F2** `feat(server): hàng đợi TTS theo hạn và cache theo nội dung`
- Phụ thuộc: F1, S3.
- File: `server/**`.
- Thay đổi: dùng model F1 đã nạp. `PUT tts-queue` khai báo tập mong muốn. **(Bổ sung)** `GET tts-queue` trả trạng thái mọi item trên một URL. Hàng đợi khoá theo `(principal.id, sid)`. `GET /v1/clips/{clipId}` trả Opus; clip dùng chung giữa các principal vì id theo nội dung. Một stream TTS duy nhất (hoặc số stream S3 chọn). Trong lúc `state: loading`, `PUT` vẫn nhận và giữ hàng đợi.
- Kết quả nhìn thấy: gửi 30 câu, lấy về 30 clip nghe được.
- Unit: item epoch cũ bị bỏ; clip trùng id không sinh lại; item `dueS` sớm hơn chạy trước; gửi lại cùng tập không tạo job trùng. **(Bổ sung)** `GET tts-queue` phản ánh đúng `queued → running → ready`; hai principal giả dùng cùng `sid` không ghi đè hàng đợi của nhau, và cùng một câu chỉ sinh một clip.
- Live: skill `verify` gửi `PUT tts-queue` với 30 câu tiếng Việt cố định, poll `GET tts-queue` tới khi cả 30 item `ready`, rồi tải `GET /v1/clips/{clipId}` cho từng clip; cả 30 trả 200. `ffprobe` đọc được cả 30 file, độ dài lệch `X-Duration-S` ≤ 0,05 s. **(Rework C1)** Thêm một lượt tải 1 clip từ service worker của extension do skill `verify` nạp (manifest không có host permission): `X-Duration-S` đọc được, khác `null`.
- Perf: TTFA p95 (từ `PUT` tới khi item có `dueS` sớm nhất trả 200) và RTF trung bình trên 30 câu đó, đo bằng script `verify` trên máy đích. Baseline S3. Fail nếu TTFA p95 hoặc RTF vượt baseline S3 quá 10%.

**F3a** `feat(server): nguồn phụ đề dự phòng qua yt-dlp`
- Phụ thuộc: F1, S1, S2.
- File: `server/**`.
- Thay đổi: `GET /v1/captions/{videoId}?lang=`. Gọi yt-dlp phiên bản ghim, chuyển json3 hoặc vtt thành `Cue[]`, bỏ event chỉ chứa xuống dòng, cache kết quả trên đĩa. 429 từ YouTube thành 429 kèm `Retry-After`. Không có track thì 404. **(Rework C1)** Biến môi trường `YD_YTDLP=fake429` thay yt-dlp bằng bản giả luôn báo 429, để live của F3 kiểm được nhánh này trong trình duyệt.
- Kết quả nhìn thấy: `curl` có token trả danh sách cue của một video có phụ đề.
- Unit: `subs.en.json3` → 61 cue; `s_iG9CE55wbtY.en-orig.json3` → 584 cue (event chỉ có `"\n"` bị bỏ), số cặp cue liên tiếp chồng nhau sau khi cắt `endS` = 0 (trước khi cắt là 555, `m4.out`), trung vị `endS − startS` = 1,76 s; file vtt → cue đúng thời gian; yt-dlp báo 429 → HTTP 429 + `Retry-After`; không có track → 404. yt-dlp được thay bằng fake ở ranh giới process.
- Live: `curl /v1/captions/dQw4w9WgXcQ?lang=en` với token trả ≥ 1 cue. Chạy được trên runner (E5 lấy được phụ đề của video này). Gọi lần hai trả từ cache, log server không có lần gọi yt-dlp mới.
- Perf: thời gian lần gọi đầu cho video 20 phút, so với thời gian nguồn server của S2. Fail nếu p95 vượt S2 quá 20%. Lần gọi từ cache ≤ 100 ms (đề xuất).

**F3** `feat(extension): lấy phụ đề và gộp câu`
- Phụ thuộc: R0, S2, F1b, F3a.
- File: `extension/**`, fixture phụ đề.
- Thay đổi: MAIN world đọc track và chặn timedtext, dự phòng `/v1/captions` (F3a). Chọn track. Gộp cue thành segment. Báo "chưa hỗ trợ" khi không có phụ đề hoặc là livestream. Thay fixture nếu S2 chưa thay.
- Kết quả nhìn thấy: bật extension trên video có phụ đề, danh sách segment có sẵn; video không phụ đề hiện "chưa hỗ trợ".
- Unit: fixture cho số segment ổn định (snapshot); event chỉ có xuống dòng bị bỏ; `endS` của cue ASR cắt theo quy tắc mục 2 (cùng hàm, cùng kết quả với F3a trên cùng fixture: 0 cặp chồng, 584 cue); nguồn trong trang trả 0 byte thì chuyển sang nguồn server, request tới `/v1/captions` mang header `Authorization`. **(Rework C1)** `/v1/captions` trả 429 kèm `Retry-After: 30` thì không gọi lại trước 30 s; trả 429 không có `Retry-After` thì dùng lịch backoff mặc định.
- Live: trên trang fixture, đủ ba nhãn (đọc được / không có track / có track nhưng lỗi). **(Rework C1)** Với server F3a chạy `YD_YTDLP=fake429`, log của service worker ghi `Retry-After` đọc được (khác `null`), và log server không có request `/v1/captions` thứ hai trong thời hạn đó. Trên YouTube thật bằng profile có giao diện, nhãn khớp bảng S2 cho cả 15 video.
- Perf: thời gian từ lúc bật tới khi có segment chứa playhead, đo bằng timestamp trong log của skill `verify`. Baseline: thời gian tới cue đầu tiên của S2 cho từng nguồn. Fail nếu p95 vượt S2 quá 20%. Gộp cue cho file ASR 1167 event ≤ 50 ms trong unit bench (đề xuất).

**F4** `feat(extension): provider dịch` (**chờ duyệt**: popup chọn provider, ô key, xin optional host permission)
- Phụ thuộc: F3, S6.
- File: `extension/**`.
- Thay đổi: gtx mặc định, API kiểu OpenAI (URL, key, model, xin optional host permission), cache bản dịch, thông báo lỗi, backoff theo S6.
- Kết quả nhìn thấy: chọn provider trong popup, phụ đề dịch xuất hiện; lỗi hiện thông báo cụ thể.
- Unit: 429 được backoff đúng lịch S6; kết quả AI lệch id bị từ chối và gửi lại; batch gtx tách lại đúng số dòng.
- Live: trên trang fixture với provider giả (server HTTP giả trả gtx đã ghi), dịch hết video 10 phút, segment thiếu = 0. Một lượt với gtx thật trên máy người dùng.
- Perf: thời gian dịch xong 60 s đầu tính từ lúc bật, và số request cho video 20 phút. Baseline: p95 mỗi batch và cỡ batch của S6. Fail nếu thời gian 60 s đầu vượt S6 p95 × 1,2, hoặc số request vượt `ceil(số segment / cỡ batch S6)` cộng số lần thử lại.

**F5** `feat(extension): chế độ chỉ phụ đề, nút player, phím tắt` (**chờ duyệt**)
- Phụ thuộc: F1b, F4, S4, Q7.
- File: `extension/**`.
- Thay đổi: overlay song ngữ hoặc chỉ bản dịch, cỡ chữ, màu, vị trí. Nút trên player, phím tắt Q7 chọn. Popup đầy đủ, mở rộng popup ghép cặp của F1b. Chế độ chỉ phụ đề không cần server. **(Bổ sung)** Popup hiện server đang dùng: loại (máy này / mạng riêng / internet) và host, không hiện token. Khi server không trả lời, nút "Lồng tiếng" bị khoá và kèm lý do theo `ServerEndpoint.kind` (local: lệnh khởi động; máy khác: URL và lỗi), còn "Chỉ phụ đề" vẫn bật được.
- Kết quả nhìn thấy: tắt server, bật "Chỉ phụ đề", phụ đề dịch hiện đúng lúc.
- Unit: overlay chọn đúng nội dung theo chế độ song ngữ / chỉ bản dịch; cài đặt kiểu chữ lưu và đọc lại đúng; nút không bị chèn hai lần khi player dựng lại. **(Bổ sung)** Popup chọn đúng thông báo cho từng `kind` khi server không trả lời; popup không bao giờ hiển thị token.
- Live: tắt server, chế độ chỉ phụ đề vẫn chạy, tốc độ 1,5× giữ nguyên, phụ đề gốc của YouTube ẩn. Phím tắt bật/tắt được. **(Bổ sung)** Trỏ URL server tới một IP LAN không có server: popup hiện "Không kết nối được tới <URL>", "Chỉ phụ đề" vẫn chạy.
- Perf: độ trễ từ lúc `currentTime` vượt `startS` tới khi overlay đổi chữ, đo bằng `requestVideoFrameCallback` trên trang fixture. Chưa có baseline. Fail nếu p95 > 150 ms (đề xuất).

**F6** `feat(extension): scheduler phát lồng tiếng` (**chờ duyệt**)
- Phụ thuộc: F2, F5, S5.
- File: `extension/**`.
- Thay đổi: state machine: lookahead, `pausedBy`, `epoch`, bỏ clip cũ, quảng cáo, SPA. Hai thanh âm lượng, hạ nhỏ tiếng gốc. Đường phát S4 chọn.
- Kết quả nhìn thấy: bật lồng tiếng, giọng Việt phát theo câu; tua thì chuyển ngay sang câu mới.
- Unit: từng chuyển trạng thái của state machine; `pausedBy=user` không bao giờ tự chạy lại; tăng `epoch` thì clip cũ bị bỏ dù về muộn; `.ad-showing` chuyển sang `pausedBy=ad`.
- Live (kịch bản S5 trên trang fixture với server F2): câu cũ được phát = 0; tự chạy lại sau khi người dùng pause = 0.
- Perf: số lần và tổng giây video phải dừng chờ trên video chuẩn 10 phút, lệch hình–giọng p95. Đo bằng log của skill `verify`. Baseline: số dừng mô phỏng của S3 và độ lệch của S5. Fail nếu vượt baseline quá 10%.

**F7** `feat(extension): khớp nhịp` (**chờ duyệt**)
- Phụ thuộc: F6, **Q6**.
- File: `extension/**`.
- Thay đổi: chỉnh tốc độ giọng và video có giới hạn, theo công thức PSM §7 và giới hạn Q6. Chỉ một chế độ: giá trị số thực không làm tròn, **không sao chép marker `+0.001`** và chế độ hai chữ số của bản mẫu. Tốc độ tự đặt được nhận ra qua `appliedRate`.
- Kết quả nhìn thấy: câu tiếng Việt dài hơn câu gốc được đọc nhanh hơn và video chậm lại vừa đủ.
- Unit, tách hai nhóm:
  - Công thức thuần, sai số 1e−9, lấy hệ số **thô** (trước clamp) từ PSM §9: T11 V4,A6 → 0,8/1,2; T13 V1,A9 → 0,2/1,8; T14 → c ≈ 0,7384615385, audio A ≈ 1,1076923077, B ≈ 1,4769230769.
  - Clamp và setter, tính theo giới hạn Q6 thay vì giá trị có marker của bản mẫu. Ví dụ nếu Q6 giữ giới hạn bản mẫu: T13 ở tốc độ 2× cho video `0,75 × 2 = 1,5` và giọng `1,5 × 2 = 3,0`. Nếu Q6 đặt trần tuyệt đối giọng 1,5×, giọng T13 là 1,5. Test setter đọc lại `video.playbackRate` thật trên trang fixture và so với giá trị mong đợi, sai số 1e−6.
- Live: trên video chuẩn có giọng giả dài hơn câu gốc, không câu nào đè lên câu sau quá 0,3 s; khi tắt, `playbackRate` trở về đúng tốc độ người dùng chọn.
- Perf: số lần đổi `playbackRate` mỗi phút trên video chuẩn, đo bằng log của skill `verify`. Chưa có baseline. Fail nếu vượt số câu mỗi phút × 2 (mỗi câu tối đa một lần đặt và một lần trả về), vì đổi tốc độ dày hơn thế là giật hình.

**F8** `feat(server): lấy nguồn audio, tách nền, cache nền theo đoạn`
- Phụ thuộc: F2, S1, S3.
- File: `server/**`.
- Thay đổi: theo S1/S3: yt-dlp, tách theo đoạn 30 s có crossfade, ưu tiên đoạn quanh playhead, chính sách ưu tiên CPU S3 chọn. Lệnh cập nhật yt-dlp. **(Bổ sung)** `PUT /v1/bg/{videoId}` nhận `videoId` (giống dubflow), server tự chọn format, tính và trả `trackKey`. Lỗi nguồn trả mã cố định (`source_blocked`, `rate_limited`, `unavailable`). Nguồn audio là một interface bên trong server, nên sau này thay được nguồn khác (ví dụ khi IP máy thuê bị chặn) mà không đổi API.
- Kết quả nhìn thấy: manifest của một video tăng dần số đoạn sẵn sàng, đoạn tải về nghe được nền không lời.
- Unit: manifest đúng sau khi tua; đoạn quanh playhead mới được xếp trước; ranh giới crossfade đúng độ dài; nguồn lỗi 429 thì `state: error` kèm `rate_limited`. **(Bổ sung)** Nguồn giả báo "Sign in to confirm you're not a bot" thì `error: source_blocked`. Hai lần `PUT` cùng `videoId` trả cùng `trackKey` và chỉ tạo một job.
- Live: skill `verify` chạy với file audio cục bộ 3 phút làm nguồn (không gọi YouTube; F8 tạo file này dưới `server/tests/fixtures/`, K4). `PUT /v1/bg/{videoId}` rồi tua tới phút 2: đoạn chứa phút 2 sẵn sàng trước các đoạn còn lại; `GET seg` trả audio đúng độ dài.
- Perf: khi tách chạy cùng TTS, TTFA p95 của TTS và thời gian tới đoạn nền đầu tiên ở playhead. Baseline: tổ hợp tương ứng của S3. Fail nếu TTFA p95 tăng quá `maxTtfaIncrease` của S3 (mặc định đề xuất 25% nếu S3 không suy ra được), hoặc thời gian tới đoạn đầu vượt S3 quá 20%.

**F9** `feat(extension): chuyển sang nhạc nền` (**chờ duyệt**)
- Phụ thuộc: F6, F8, S5.
- File: `extension/**`.
- Thay đổi: đoạn có nền thì tắt tiếng video, phát nền đồng bộ. Đoạn chưa có thì hạ nhỏ tiếng gốc. Xem lại dùng cache ngay.
- Kết quả nhìn thấy: đang nghe tiếng gốc nhỏ, tới đoạn đã có nền thì chuyển sang nền không lời.
- Unit: bộ trộn chọn nguồn theo từng đoạn (có nền → tắt tiếng video + phát nền; chưa có → hạ tiếng gốc); đoạn nền về sau khi tua đi thì không phát.
- Live: tua vào đoạn đã có nền, chuyển sang trong ≤ 1 s. Mở lại video đã xem, đoạn có cache phát nền ngay từ giây đầu.
- Perf: lệch hình–nền p95 sau khi tua và sau khi đổi tốc độ, đo bằng log của skill `verify`. Baseline S5. Fail nếu vượt S5 quá 10%.

**F10** `feat(server): trần dung lượng cache và xoá LRU`
- Phụ thuộc: F2, F8.
- File: `server/**`.
- Thay đổi: trần chỉnh được, xoá theo lần dùng cuối, `GET /v1/cache` và `DELETE /v1/cache/{key}`.
- Kết quả nhìn thấy: đặt trần nhỏ, cache tự xoá video cũ nhất.
- Unit: vượt trần xoá đúng track cũ nhất; không xoá track đang phát; xoá theo key chỉ xoá file của key đó.
- Live: `PUT /v1/config` đặt trần nhỏ, sinh cache cho 3 track fixture (F10 tạo dưới `server/tests/fixtures/`, K4), `GET /v1/cache` cho tổng ≤ trần và track cũ nhất đã mất. `DELETE` một key rồi thư mục của key đó không còn.
- Perf: thời gian một lượt dọn với 10.000 file trên đĩa, đo bằng unit bench. Chưa có baseline. Fail nếu > 2 s (đề xuất).

**F11** `feat(extension): hỗ trợ Shorts` (**chờ duyệt**)
- Phụ thuộc: F6, S2.
- File: `extension/**`.
- Thay đổi: nhận player Shorts, video tự lặp, vị trí nút.
- Kết quả nhìn thấy: lồng tiếng chạy trên Shorts, sang vòng lặp sau vẫn đúng.
- Unit: nhận ra URL `/shorts/` và player Shorts; `currentTime` nhảy về gần 0 thì tăng `epoch` và lên lịch lại từ đầu.
- Live: 3 Shorts lồng tiếng đủ một vòng, sang vòng sau phát lại đúng. Trên YouTube thật bằng profile có giao diện.
- Perf: N/A. Shorts dùng chung scheduler và đường phát của F6; perf đo ở F6 đã phủ.

**F12** `feat(install): cài/gỡ một lệnh + Docker CPU`
- Phụ thuộc: F2, F8, S7.
- File: `install/**`, `README.md`.
- Thay đổi: Mac native, script cho Linux/WSL, Windows, Docker image CPU. Lệnh gỡ chỉ xoá thư mục dự án. **(Bổ sung)**
  - Cuối lần cài, in **URL server và token** để dán vào trang cài đặt; token là token F1 sinh lần đầu khởi động (K2).
  - Cờ `--listen local|lan|tailscale` đặt `YD_BIND` và `YD_PUBLIC_URLS`, mặc định `local`. `tailscale` đọc IP và tên MagicDNS từ `tailscale status --json`. **(Rework N1)** Trường `DNSName` có dấu chấm cuối (`myhost.tailnet-example.ts.net.`, interrogate N1), installer cắt dấu chấm trước khi ghi `YD_PUBLIC_URLS` và in URL. **(Rework N2)** Trong WSL mà không có lệnh `tailscale`, installer thử `/mnt/c/Program Files/Tailscale/tailscale.exe`; không có nữa thì yêu cầu người dùng nhập IP hoặc tên MagicDNS bằng tay.
  - **(Rework D1)** `YD_PUBLIC_URLS` chứa mọi tên mà trang cài đặt nhận và người dùng có thể gõ, vì server không tự suy tên (mục 1 điểm 7):
    - `tailscale`: IP 100.x đầu tiên trong `Self.TailscaleIPs`, FQDN `DNSName` đã cắt dấu chấm, và nhãn đầu của `DNSName` (tên MagicDNS ngắn). Nếu `HostName` viết thường khác nhãn đầu thì không ghi `HostName`, vì MagicDNS chỉ phân giải nhãn đầu.
    - `lan`: IP của interface đi ra default route, và `hostname` viết thường, cắt ở dấu chấm đầu. Không ghi `hostname -f`, vì trên WSL nó trả `myhost.localdomain`, phân giải ra `127.0.1.1` (E11, interrogate N5).
    - Bỏ trùng; cổng là cổng người dùng gõ (với Docker là cổng publish ở host, N3).
    - E11 chạy logic này trên runner: `tailscale` cho `http://100.64.0.10:<port>,http://myhost.tailnet-example.ts.net:<port>,http://myhost:<port>`; `lan` cho `http://10.0.0.20:<port>,http://myhost:<port>`.
    - Installer in tất cả các URL này, đặt URL đầu lên trên làm URL khuyên dùng. README ghi: muốn dùng thêm tên nào thì thêm URL đó vào `YD_PUBLIC_URLS`, và xem dòng log "Host cho phép" của server.
  - Docker mặc định `-p 127.0.0.1:<port>:<port>`, chỉ mở ra ngoài khi người dùng chọn `lan` hoặc `tailscale`. **(Rework C3)** Ranh giới loopback của Docker nằm ở tham số `-p`, không ở địa chỉ bind. Image luôn đặt `YD_BIND=0.0.0.0` vì server bind `127.0.0.1` trong container thì không nhận được kết nối publish (E10c: `rc=56`). Installer đặt `YD_PUBLISHED=loopback` cho `--listen local` và `network` cho `lan`, `tailscale`, để cảnh báo của F1 khớp với thực tế.
  - README có ba mục:
    - Dùng server trên máy khác: LAN, Tailscale HTTP, `tailscale serve` HTTPS.
    - Đặt server sau reverse proxy có tên miền HTTPS, với một cấu hình Caddy mẫu và đúng `YD_PUBLIC_URLS`.
    - Rủi ro YouTube chặn IP datacenter khi chạy trên máy thuê.
  - v1 không tự động hoá việc thuê máy.
- Kết quả nhìn thấy: một lệnh cài, một lệnh gỡ; lệnh cài in ra URL và token.
- Unit: lint script (shellcheck, PSScriptAnalyzer); chế độ `--dry-run` của lệnh gỡ chỉ liệt kê đường dẫn nằm trong thư mục dự án. **(Bổ sung)** `--dry-run` của lệnh cài với từng giá trị `--listen` in đúng `YD_BIND`, `YD_PUBLIC_URLS`, `YD_PUBLISHED` và tham số `-p` của Docker. **(Rework C3)** Luật bất biến của `local`: bản native không bao giờ có `YD_BIND=0.0.0.0`; bản Docker có `YD_BIND=0.0.0.0` trong container nhưng `-p` luôn bắt đầu bằng `127.0.0.1:` và `YD_PUBLISHED=loopback`. **(Rework N1, N2)** Với output `tailscale status --json` ghi sẵn (có `DNSName` kết thúc bằng dấu chấm), `YD_PUBLIC_URLS` không có dấu chấm cuối. Môi trường WSL giả không có `tailscale` nhưng có `tailscale.exe` thì installer dùng `tailscale.exe`. **(Rework D1)** Với cùng output ghi sẵn (`DNSName` `myhost.tailnet-example.ts.net.`, `TailscaleIPs` `["100.64.0.10","fd7a:…"]`), `--listen tailscale --dry-run` in `YD_PUBLIC_URLS` có đúng ba URL: IP, FQDN và `http://myhost:<port>`. Với `hostname` giả `Lap-330.localdomain` và IP default route giả `192.168.1.5`, `--listen lan --dry-run` in `http://192.168.1.5:<port>,http://lap-330:<port>`. Với Docker và cổng publish khác cổng trong container, URL mang cổng publish.
- Live: chạy lại kịch bản S7 trên từng hệ điều hành: cài → `verify` xanh → gỡ → diff danh sách file ngoài thư mục dự án rỗng. **(Rework C3)** Docker `--listen local`: popup hiện "Server: OK" qua `http://127.0.0.1:<port>`, log server không có cảnh báo "đang mở cho máy khác", và `curl` qua IP LAN của máy bị từ chối kết nối (E10c: `rc=7`). **(Bổ sung)** Trên một hệ điều hành có Tailscale, cài với `--listen tailscale` trên máy A. Từ trình duyệt máy B, trang cài đặt dán URL và token in ra, popup hiện "Server: OK". **(Rework D1)** Vẫn từ máy B, lần lượt gõ tay ba dạng URL: IP 100.x, FQDN `.ts.net` và tên MagicDNS ngắn (nhãn đầu của `DNSName`). Cả ba đều cho "Server: OK", và log server máy A không có 403 nào. Lặp lại với `--listen lan`: máy B trong cùng LAN gõ IP LAN và `http://<hostname máy A>:<port>`. Tên máy chỉ được kiểm khi mạng đó phân giải được nó (mDNS hoặc DNS router); không phân giải được thì ghi vào PR, không tính là fail. Kịch bản `tailscale serve` và reverse proxy trong README chạy tay một lần, ghi kết quả vào PR. Hai kịch bản này không thuộc lệnh verify tự động, vì chúng đổi cấu hình mạng của máy.
- Perf: phút cài và dung lượng trên đĩa. Baseline S7. Fail nếu vượt S7 quá 20%.

**Còn chưa chứng minh:**
- Timedtext 0 byte trong E3/E4 do headless/webdriver, IP hay dạng request. S2 trên trình duyệt thật sẽ trả lời.
- Tỉ lệ thành công của yt-dlp trên nhiều video và IP nhà (S1).
- TTS chạy cùng tách nền có tranh CPU đến mức dừng video không; RTF và TTFA trên máy của nhóm; tốc độ tách trên M1–M3 (S3).
- Header thực tế trên Edge và Chrome bản thương hiệu; phím tắt trên Windows, Mac, Edge (S4). Các kết quả Chromium 160 lấy từ interrogate.md, mình chưa chạy lại.
- SDK VieNeu có tôn trọng `HF_HOME` không; VieNeu có dùng tăng tốc nào trên Mac không (S3, S7).
- Số Demucs ~1,5× và giá Cloud Translation lấy từ tài liệu trích lại, mình chưa mở nguồn gốc.
- Ngưỡng 25% của `maxTtfaIncrease` chỉ là đề xuất, chưa có số đo đứng sau. Tên hàm liệt kê giọng của SDK `vieneu` chưa kiểm.
- **(Bổ sung)** Các kết quả E8/E9 chỉ có trên Chrome for Testing 159 headless, server trên cùng máy. Chưa thử: máy thứ hai thật, Chrome bản thương hiệu, Edge, Windows, Mac (S4).
- **(Rework D1)** E11 chỉ kiểm header Host mà server nhận khi service worker gọi tên ngắn trên cùng máy (tên `myhost` phân giải qua `/etc/hosts`). Chưa kiểm một máy thứ hai phân giải tên MagicDNS ngắn, chưa kiểm tên máy qua mDNS hay DNS router trong LAN (live F12, S4). Chưa kiểm installer trên macOS và Windows lấy `hostname` ra sao.
- **(Bổ sung)** `tailscale serve` HTTPS và server riêng có tên miền HTTPS chưa được thử. Chưa biết Host header mà server nhận sau proxy (S4, F12).
- **(Bổ sung)** Chưa thử cấp `optional_host_permissions` lúc chạy. Chưa đo cảnh báo lúc cài của `http://*/*` (inferred từ tài liệu Chrome). Chưa đo chi phí preflight qua internet (S4).
- **(Bổ sung)** Chưa đo yt-dlp từ IP datacenter. Rủi ro bị chặn mới là suy luận (mục 1).
- **(Rework)** E10 chạy trên cùng Chrome for Testing 159 headless và cùng máy như E8. Expose-Headers và CORS trên response lỗi chưa thử trên Chrome bản thương hiệu, Edge, qua HTTPS hay sau `tailscale serve` (S4 có cột cho việc này). Luật `ServerEndpoint` mới mới chỉ chạy bằng Node, chưa chạy trong extension. Một tên một nhãn có thể được search domain giải ra IP công cộng; plan vẫn coi nó là `private` và chấp nhận rủi ro này (chưa đo, xem mục Thay đổi, C2).

## Questions for the operator

1. **Máy cho S3 và S7.** Máy CPU yếu nhất cụ thể là máy nào (CPU, RAM, hệ điều hành)? Mac là chip nào?
2. **Âm nền trên máy CPU.** Nếu S3 xác nhận tách nền chậm hơn tốc độ phát, bạn chọn: (a) chỉ dùng nền khi xem lại, (b) thêm nút "chuẩn bị trước" cho một video, hay (c) tắt âm nền mặc định trên máy CPU? Phương án (c) và nhánh "bỏ" ở Q3 là sửa `decisions.md:11`.
3. **yt-dlp.** Server dùng yt-dlp để tải audio và lấy phụ đề dự phòng. Cách này trái điều khoản YouTube. Bạn có chấp nhận cho nhóm dùng riêng không? Nếu S1 cho thấy cần cookie YouTube mới ổn định, bạn có cho server đọc cookie không, hay bỏ âm nền khỏi v1 (lật `decisions.md:11`)?
4. **Ngưỡng của S2.** Bao nhiêu trên 15 video đọc được phụ đề thì làm tiếp?
5. **Video đã có phụ đề tiếng Việt thủ công.** Dùng thẳng, không dịch lại? Có muốn thử YouTube tự dịch (`tlang=vi`) làm thêm một lựa chọn không?
6. **Giới hạn khớp nhịp (F7 chờ câu này).** Giữ số của bản mẫu (video 0,75–1,25, giọng 0,9–1,5, nhân với tốc độ đang xem; ở 2× giọng có thể lên 3×) hay đặt trần tuyệt đối, ví dụ giọng không quá 1,5× kể cả khi xem ở 1,5×?
7. **Phím tắt mặc định.** Alt+D trùng phím vào thanh địa chỉ, và trên Chromium 160 Linux bị bỏ khi đăng ký. Bạn chọn phím nào làm mặc định? Ví dụ Alt+Shift+D, Ctrl+Shift+Y. Người dùng vẫn đổi được ở `chrome://extensions/shortcuts`.
8. **Dịch dự phòng và cache.** Nếu gtx hay bị 429, có thêm Cloud Translation Basic (cần key và billing) không? Dung lượng cache mặc định là bao nhiêu (ví dụ 5 GB)?
9. **Cập nhật cho bạn bè.** git pull, file zip hay script tự cập nhật? Có cần nút "sao chép chẩn đoán" không?
10. **Phiên bản tối thiểu** của Chrome và Edge cần hỗ trợ.
11. **(Bổ sung) Sửa `decisions.md:4`.** Dòng đó ghi "server local trên máy mỗi người dùng (không có server chung)". Bạn có đồng ý đổi thành "server chọn được, mặc định local; sau này có server host chung" không? Plan đã viết theo ý mới.
12. **(Bổ sung) Đo yt-dlp từ máy thuê từ khi nào?** v1 không giải rủi ro IP datacenter. Có muốn S1 thêm một lượt đo từ một VPS ngay bây giờ để biết sớm mức độ, hay để tới lúc chọn máy thuê?
13. **(Bổ sung) LAN qua HTTP dạng rõ.** Plan cho phép `http://` trong LAN, kèm dòng nhắc rằng token đi qua mạng dạng rõ. Bạn muốn giữ như vậy, hay bắt buộc HTTPS (hoặc Tailscale) với mọi server không ở máy này?

## Thay đổi so với bản đã duyệt

Bản đã duyệt có sha256 `3a6cd03d…80cdf78`. Mỗi dòng dưới đây là một chỗ sửa. Trong thân plan, các chỗ sửa được đánh dấu "(Bổ sung)"; các chỗ sửa ở vòng rework được đánh dấu "(Rework C1/C2/C3/N1–N5)" và ghi ở dòng D25–D33; vòng rework 2 đánh dấu "(Rework D1)" và "(Rework Nx của vòng 2)", ghi ở dòng D34–D38. Mọi phần khác giữ nguyên từng chữ, trừ các dòng nối ghi trong bảng.

| # | Chỗ sửa | Bản đã duyệt | Bản bổ sung | Căn cứ |
|---|---|---|---|---|
| D1 | Tiêu đề, Goal | Server local | Server chọn được: local, mạng riêng, internet; thêm đoạn tóm tắt phạm vi sửa | Ý mới của chủ dự án |
| D2 | Route | — | Ghi run mới, sha256 đầu vào, nguồn dubflow đọc thêm, prototype `p7-remote`, principle Redesign from First Principles; nhãn "Principle đã áp dụng" đổi thành "… ở bản đã duyệt" | Brief |
| D3 | Bằng chứng | E1–E7 | Thêm E8 (ma trận đích × biến thể manifest × ngữ cảnh) và E9 (header qua HTTPS, cache preflight), kèm giới hạn của chúng | `prototypes/p7-remote/` |
| D4 | Mục 1, rủi ro 1 | yt-dlp chạy trên máy người dùng | Thêm rủi ro IP datacenter khi server ở máy thuê; v1 không giải; cache theo `videoId` dùng chung | Ý mới; BC §6; E5 |
| D5 | Mục 1, điểm 7 | Bind 127.0.0.1; token "lúc cài"; Host loopback; Origin nếu có; **luật `Sec-Fetch-Site`** | Một bộ luật cho mọi chế độ: Bearer → `Principal`; Origin nếu có phải là `chrome-extension://`; server trả CORS nên không cần host permission; Host theo danh sách cấu hình; **bỏ luật `Sec-Fetch-Site`**; chặn `http://` ra internet | E8, E9, K2, K3 |
| D6 | Mục 1, "Còn thiếu" điểm 1, thêm điểm 11–12 | Thông báo kèm lệnh khởi động | Thông báo theo loại server; ghi việc lật một phần `decisions.md:4`; liệt kê các phần để sau và chỗ thiết kế giữ cửa cho chúng | Ý mới |
| D7 | Bảng spike, dòng S4 | Loopback | Thêm ma trận 5 đích từ máy thứ hai thật, 4 biến thể manifest, LNA/CORS/mixed content | Brief việc 4 |
| D8 | Mục 2, sơ đồ kiến trúc | Server chỉ bind 127.0.0.1 | Ba chỗ chạy; Auth → `Principal`; source fetcher nhận `videoId`; cache dùng chung | Brief việc 1 |
| D9 | Mục 2, mô hình dữ liệu | — | `BgTrackKey` do server tính; thêm `ServerEndpoint`, `Principal`; `serverUrl: string \| null` | Model the Domain |
| D10 | Mục 2, API | Không có `OPTIONS`; `PUT /v1/bg/{trackKey}`; poll từng clip | Thêm `OPTIONS` (CORS), `authModes` trong health, `GET tts-queue` (poll một URL), `PUT /v1/bg/{videoId}`, mã lỗi nguồn, `role: owner` cho `PUT config` và `DELETE cache`, hàng đợi khoá theo principal | Brief việc 3; E9; dubflow BC §6 |
| D11 | Mục 2, đường phát | A/B/C, nghiêng về A hoặc B; `sig = HMAC(token, …)` do extension tính | Mặc định A, vì chỉ A chạy được với mọi đích đã thử (E8). B chỉ dùng được với IP hoặc HTTPS. `sig` do server cấp bằng `HMAC(serverSecret, principal, path, exp)` | E8; tương thích đăng nhập |
| D12 | Mục 3, thứ tự merge | — | Ghi rõ không thêm PR, không đổi cạnh | Đã kiểm bằng script (Verification) |
| D13 | Mục 3, quy tắc xác minh | Không nói CI lấy model từ đâu | CI dùng `YD_TTS=fake`; ô cần model thật chạy trên máy người dùng | K1 |
| D14 | R0 | `/v1/health` stub; nguồn fixture "của lần chạy này" | Manifest không có host permission cho server; stub trả CORS; verify có `--server-url` và đọc token từ thư mục dữ liệu; khai báo fixture "video chuẩn", "audio 3 phút", "3 track"; nguồn fixture trỏ về run cũ | K2, K3, K4, E8 |
| D15 | S4 (bảng R0 và spike) | Gọi loopback | Thêm ma trận đích server và hai kết luận phải chốt | Brief việc 4 |
| D16 | F1 | Chỉ bind 127.0.0.1; luật `Sec-Fetch-Site`; token lúc cài | `YD_BIND`, `YD_PUBLIC_URLS`; middleware chung; CORS; token lần đầu khởi động; `YD_TTS=fake`; unit và live thêm ca CORS, Host theo cấu hình, role, bind LAN; bỏ ca `Sec-Fetch-Site`, thay ca M2 bằng Origin | D5, K1, K2 |
| D17 | F1b | Ô port và token | Ô URL server + "Dùng mặc định"; phân loại `ServerEndpoint`; chặn `http://` ra internet; live chạy thêm với server qua IP LAN | Brief việc 5 |
| D18 | F2 | Poll `GET /v1/clips/{id}` | Thêm `GET tts-queue`, khoá hàng đợi theo principal; live poll một URL | D10 (do API đổi; F2 không có trong danh sách brief) |
| D19 | F5 | Popup không biết loại server | Popup hiện loại server và lý do lỗi theo `kind`; không hiện token | Brief việc 5 |
| D20 | F8 | `PUT /v1/bg/{trackKey}` | `PUT /v1/bg/{videoId}`, server tính `trackKey`, mã lỗi nguồn, nguồn audio là interface trong server; fixture audio 3 phút do F8 tạo | D10, K4 (F8 không có trong danh sách brief) |
| D21 | F10 | "3 track fixture" chưa có chỗ | Ghi F10 tạo dưới `server/tests/fixtures/` | K4 |
| D22 | F12 | Cài local | In URL + token; `--listen local\|lan\|tailscale`; Docker mặc định chỉ loopback; README cho Tailscale, reverse proxy HTTPS, rủi ro IP datacenter | Brief việc 5 |
| D23 | Còn chưa chứng minh | — | Thêm 4 dòng: giới hạn E8/E9, `tailscale serve` và tên miền HTTPS, optional permission và preflight qua internet, yt-dlp từ datacenter | |
| D24 | Questions | Q1–Q10 | Thêm Q11 (`decisions.md:4`), Q12 (đo yt-dlp từ máy thuê), Q13 (LAN qua HTTP) | |
| D25 | Route, Bằng chứng (rework) | — | Thêm đoạn "Vòng rework"; xoá dòng trống làm vỡ bảng giữa E7 và E8; thêm E10 (`prototypes/p8-rework/`: CORS Expose và CORS khi lỗi, luật `ServerEndpoint` mới, Docker bind và publish) | Interrogate C1–C3, N3 |
| D26 | Mục 1 điểm 7, bảng API (đoạn mở đầu, dòng `OPTIONS *`) (rework) | CORS chỉ có Allow-Origin, Allow-Headers, Allow-Methods, Max-Age | Mọi response cho `chrome-extension://` mang `Access-Control-Expose-Headers: X-Duration-S, Retry-After`; response lỗi cũng kèm CORS | C1, E10a |
| D27 | Mục 1 điểm 7 (Host, HTTP rõ), mục 2 `ServerEndpoint` (rework) | `private` chỉ gồm RFC 1918, `100.64/10`, `fd7a:…/48`, `*.ts.net`, `*.local`; `[::1]` là `local` | Thêm tên một nhãn, `.home.arpa`, `.lan`, `.internal`, `fc00::/7`, `fe80::/10`, `169.254/16`; `[::1]` bị từ chối; phân loại trên WHATWG `URL` và cắt dấu chấm cuối; lời nhắn từ chối gợi ý IP hoặc tên MagicDNS; Host loopback luôn được phép | C2, C3, N1, E10b, E10c |
| D28 | Mục 2 sơ đồ, ghi chú content script; câu cảnh báo quyền ở mục 1 điểm 7 và Route (rework) | "Cài không hiện cảnh báo quyền"; "content script bị chặn với cả 4 đích" | "Server không thêm cảnh báo quyền nào"; content script bị chặn khi chưa cấp LNA, sau khi cấp thì bị luật Origin chặn; sơ đồ ghi Docker local | N4, N5, C3 |
| D29 | F1 (rework) | Cảnh báo suy từ `YD_BIND`; unit không kiểm CORS trên lỗi | `YD_PUBLISHED`; CORS ở tầng ngoài cùng; unit thêm Expose, CORS trên 401/403/429, Host loopback khi bind `0.0.0.0`, dấu chấm cuối, ba ca cảnh báo; live thêm `curl -i` kiểm header | C1, C3, N1 |
| D30 | F1b (rework) | Unit phân loại 9 URL | Đủ 26 ca của E10b; tách "Token sai" khỏi lỗi mạng; live thêm tên máy một nhãn và ca token sai/tắt server | C1, C2, N1 |
| D31 | F2, F3a, F3 (rework) | Live tải clip bằng `curl`; F3 không kiểm `Retry-After` | F2 live tải 1 clip từ service worker và đọc `X-Duration-S`; F3a thêm `YD_YTDLP=fake429`; F3 unit và live kiểm `Retry-After` | C1 (F2, F3a, F3 không có trong danh sách brief; sửa vì đây là chỗ duy nhất bắt được C1 trong trình duyệt) |
| D32 | F12, S7 (rework) | Unit "`local` không bao giờ in `0.0.0.0`" | Image đặt `YD_BIND=0.0.0.0`, ranh giới ở `-p 127.0.0.1:`, `YD_PUBLISHED`; bất biến `local` viết lại cho native và Docker; cắt dấu chấm của `DNSName`; WSL thử `tailscale.exe`; S7 ghi ca WSL + Tailscale Windows | C3, N1, N2 |
| D33 | S4, Còn chưa chứng minh, Verification (rework) | — | S4 thêm cột đọc header và mã lỗi; thêm giới hạn của E10; Verification ghi lệnh của vòng rework | C1 |
| D34 | Route, Bằng chứng (rework 2) | — | Thêm đoạn "Vòng rework 2"; thêm E11 (`prototypes/p9-host/`: sinh `YD_PUBLIC_URLS`, middleware Host theo chữ mới, service worker gọi qua FQDN, tên ngắn, IP Tailscale, IP LAN, loopback) | D1 vòng 2 |
| D35 | Mục 1 điểm 7 (Host, CORS trên lỗi) (rework 2) | Danh sách Host = `YD_PUBLIC_URLS` + loopback + "địa chỉ server đang bind"; "403 do Host" đọc được trên mọi request | Danh sách Host chỉ từ `YD_PUBLIC_URLS` + loopback, bind không thêm gì, server không tự suy tên ngắn, log khởi động in danh sách; `<port>` là cổng trong Host (cổng publish với Docker); 403 do Host chỉ đọc được trên health và trả `host_not_allowed` | D1, N1, N3 vòng 2; E11 |
| D36 | F1 (rework 2) | Host lấy từ `YD_BIND` và `YD_PUBLIC_URLS`; kết quả nhìn thấy gọi qua IP LAN chỉ với `YD_BIND=0.0.0.0`; CORS là middleware ngoài cùng | Host chỉ từ `YD_PUBLIC_URLS`; body `host_not_allowed`; kết quả nhìn thấy đặt `YD_PUBLIC_URLS`; CORS là ASGI wrapper bọc cả app; unit thêm bind `0.0.0.0` không có danh sách → 403, tên ngắn chỉ được nhận khi có trong danh sách, log danh sách Host, 500 có CORS | D1, N1, N2 vòng 2 |
| D37 | F1b (rework 2) | Live IP LAN không đặt `YD_PUBLIC_URLS`; "Kiểm tra" gọi tiếp `/v1/voices` dù health lỗi | "Kiểm tra" dừng ở health 403 `host_not_allowed` và hiện "không nhận tên"; unit cho ca này và cho token có ký tự lạ; live IP LAN đặt `YD_PUBLIC_URLS`; live thêm ca tên máy không có trong danh sách | D1, N1, N4 vòng 2 |
| D38 | F12, Còn chưa chứng minh (rework 2) | `YD_PUBLIC_URLS` chỉ có IP và FQDN; live chỉ dán URL in ra | Installer ghi thêm tên MagicDNS ngắn (`tailscale`) và `hostname` ngắn (`lan`), không ghi `hostname -f`; unit `--dry-run` kiểm ba URL Tailscale, hai URL LAN, cổng publish; live máy B gõ tay IP, FQDN, tên ngắn | D1 vòng 2; E11 |

**K1–K4 của interrogate.md:**
- **K1**: làm theo đề xuất (D13, D16).
- **K2**: làm theo đề xuất (D5, D14, D16, D22).
- **K3**: giải theo hướng khác đề xuất. Interrogate đề xuất thêm `host_permissions` loopback để extension gửi `Sec-Fetch-Site: none`. Hướng đó chỉ đúng ở loopback: E8 cho thấy HTTP tới máy khác không có `Sec-Fetch-*`, và host permission cho một URL do người dùng tự đặt phải xin lúc chạy. Bản bổ sung bỏ luật `Sec-Fetch-Site`, để server trả CORS và kiểm Origin. Ca K3 (extension không có host permission gọi loopback) trở thành ca unit → 200 của F1, và là một biến thể trong ma trận S4. S4 ghi phương án dự phòng `optional_host_permissions` (D5, D14, D15).
- **K4**: khai báo trong R0 (D14), F8 (D20), F10 (D21).

Hai bảng finding của vòng 2 và vòng 3 bên dưới được giữ làm lịch sử. Các chỗ nhắc luật `Sec-Fetch-Site` trong đó (B1, C2, M2) đã bị D5 thay thế.

## Thay đổi theo từng finding của interrogate vòng 2 của bản bổ sung (vòng rework 2)

Đầu vào: `interrogate.md` ở workspace root (plan.md sha256 `542f68ce…a5fa64`), một finding chặn D1 và chín finding không chặn N1–N9. Finding D1 của interrogate không phải dòng D1 của bảng "Thay đổi so với bản đã duyệt"; trong bảng đó nó được ghi là "D1 vòng 2".

| Finding | Câu trả lời đã đổi thế nào |
|---|---|
| D1 | Chạy lại bằng E11. Mình chọn hướng (a) của interrogate: installer ghi tên ngắn vào `YD_PUBLIC_URLS`. Mình không chọn cách F1 tự nhận nhãn đầu của mọi FQDN, vì khi đó danh sách server nhận và danh sách `--dry-run` in ra không còn trùng nhau. (b) Ghi rõ bind không thêm địa chỉ nào; đặt `YD_PUBLIC_URLS` cho kết quả nhìn thấy của F1 và live IP LAN của F1b. (c) Live F12 cho máy B gõ tay IP, FQDN và tên ngắn. Thêm: server in danh sách Host lúc khởi động, health 403 trả `host_not_allowed`, và "Kiểm tra" của F1b hiện "không nhận tên" thay vì "Không kết nối được". Người tự đặt `YD_PUBLIC_URLS` thiếu tên vì vậy thấy đúng lý do. E11 cho thấy: danh sách do installer sinh nhận đủ IP, FQDN và `myhost`. Server không có `YD_PUBLIC_URLS` từ chối IP LAN với body đọc được, còn request có token thì `Failed to fetch` (D35–D38). |
| N1 | Sửa câu ở mục 1 điểm 7: 403 do Host chỉ đọc được trên health. "Kiểm tra" lấy lý do từ health (D35, D37). E11 tái hiện: `voices` → `Failed to fetch`, health → 403 có body. |
| N2 | CORS là ASGI wrapper bọc cả app; unit F1 thêm ca 500 có CORS (D36). Mình chưa chạy lại phép đo FastAPI. |
| N3 | Ghi `<port>` là cổng trong Host, tức cổng publish với Docker (D35, F12). |
| N4 | F1b kiểm ký tự token lúc lưu và thêm ca unit (D37). |
| N5 | Không đổi luật phân loại. Installer không còn in `hostname -f`, nên người dùng không được gợi ý tên `.localdomain`. URL có path vẫn bị cắt về `origin`; F1b có thể báo việc này, nhưng vòng này chưa sửa. |
| N6, N7, N9 | Không đổi ở vòng này. Đây là ghi chép bằng chứng và một câu "UI chỉ đọc `kind`" chưa chính xác. Không có lần chạy nào cho thấy người dùng gặp lỗi. F1b tự quyết khi viết dòng nhắc HTTP rõ. |
| N8 | Không đổi. README của F12 hướng dẫn `tailscale serve` và reverse proxy, và đã ghi đúng `YD_PUBLIC_URLS`. Thiếu cảnh báo log chỉ làm mất một dòng nhắc, không chặn request nào. |

## Thay đổi theo từng finding của interrogate bản bổ sung (vòng rework)

Đầu vào: `interrogate.md` của node interrogate (plan.md sha256 `8efbc89d…ee853`) và gate `rework` của adversary haiku (F-1, F-2, trùng C1, C2).

| Finding | Câu trả lời đã đổi thế nào |
|---|---|
| C1 (haiku F-1) | Chạy lại bằng E10a: thiếu Expose thì `X-Duration-S` = null; thiếu CORS trên lỗi thì 429 và 401 thành `Failed to fetch`; có cả hai thì đọc được hết, qua loopback lẫn IP LAN. Plan thêm `Access-Control-Expose-Headers: X-Duration-S, Retry-After` và CORS trên mọi response lỗi cho `chrome-extension://` ở mục 1 điểm 7, bảng API và F1. Unit F1 kiểm header trên 200/401/403/429. Vì `curl` không bắt được lỗi này, kiểm trong trình duyệt được thêm ở F1b (token sai ≠ mất kết nối), F2 (đọc `X-Duration-S` từ service worker) và F3 (đọc `Retry-After` với `YD_YTDLP=fake429` của F3a). S4 có thêm cột cho việc này (D26, D29–D31, D33). |
| C2 (haiku F-2) | Chạy lại bằng E10b với luật mới trên 26 URL. `private` thêm tên một nhãn, `.home.arpa`, `.lan`, `.internal`, `fc00::/7`, `fe80::/10`, `169.254/16`. Lời nhắn từ chối không còn khẳng định "server ngoài internet", mà gợi ý dùng IP hoặc tên MagicDNS. `[::1]`: chọn từ chối kèm gợi ý `127.0.0.1` thay vì bắt server nghe thêm `::1`. Lý do: `localhost` và `127.0.0.1` đã đủ cho chế độ local, còn nghe hai socket là thêm code ở F1. Quyết định này đảo lại được. Tên không có trong danh sách (ví dụ `nas.example.org` trên DNS nội bộ) qua HTTP vẫn bị từ chối, và lời nhắn chỉ cách dùng IP. Mình chọn từ chối thay vì chỉ cảnh báo, để token không bao giờ đi HTTP rõ ra internet chỉ vì người dùng bấm qua một cảnh báo (D27, D30). |
| C3 | Chạy lại bằng E10c: bind `127.0.0.1` trong container → `rc=56`; bind `0.0.0.0` → 200 với `Host: 127.0.0.1:<port>`; gọi qua IP LAN → `rc=7`. Plan tách địa chỉ bind khỏi phạm vi công bố: image Docker đặt `YD_BIND=0.0.0.0`, installer đặt `YD_PUBLISHED=loopback\|network`, cảnh báo của F1 đọc `YD_PUBLISHED`. Host loopback luôn nằm trong danh sách cho phép. Bất biến của `local` ở unit F12 viết lại theo `-p 127.0.0.1:` (D27, D29, D32). |
| N1 | Cắt dấu chấm cuối ở ba chỗ: installer F12 khi đọc `DNSName`, `ServerEndpoint` khi lưu URL (E10b cho thấy `origin` giữ dấu chấm), và F1 khi so Host (D27, D29, D30, D32). |
| N2 | F12 thử `tailscale.exe` trong WSL, không có thì cho nhập tay. S7 ghi ca này (D32). |
| N3 | Xoá dòng trống giữa E7 và E8 (D25). |
| N4 | Đổi câu thành "server không thêm cảnh báo quyền nào lúc cài", kèm số đo `getPermissionWarningsByManifest` của interrogate (D28). |
| N5 | Ghi điều kiện "khi chưa cấp quyền LNA" và hành vi sau khi cấp (D28). |
| N6 | Không phải finding; không đổi. |
| haiku "F12 thiếu phụ thuộc F1b" | Interrogate đã loại; không đổi. |

## Thay đổi theo từng finding của interrogate vòng 2 (vòng 3 của plan)

| Finding | Câu trả lời đã đổi thế nào |
|---|---|
| C1 | F3 phụ thuộc `R0, S2, F1b, F3a`; F5 phụ thuộc `F1b, F4, S4, Q7`. Đồ thị có cạnh F1b → F3 và F1b → F5, kèm dòng "mọi PR extension gọi server đều chờ F1b". F4, F6, F7, F9, F11 kế thừa qua F3/F5. Unit của F3 kiểm request `/v1/captions` có `Authorization`. |
| C2 | Chọn cách miễn token cho `GET /v1/health`. Ghi ở mục 1 điểm 7, đoạn mở đầu bảng API và dòng `/v1/health` của bảng. Health vẫn qua kiểm Host/Origin/`Sec-Fetch-Site`, không trả dữ liệu nhạy cảm. Popup `popup-health` của R0 vẫn xanh sau khi merge F1. Unit của F1 có ca health không token → 200 và health từ trang web → 403. Lý do chọn cách này thay vì gộp F1+F1b: giữ F1 là PR chỉ sửa `server/**` và F1b là PR đổi tương tác cần duyệt riêng. |
| C3 | Chuyển việc nạp model lúc khởi động sang F1 (F1 phụ thuộc thêm S3); F2 chỉ còn hàng đợi và cache, dùng model F1 đã nạp. Unit của F1 dùng model fake; live và perf dùng model thật. |
| M1 | Server chấp nhận mọi Origin `chrome-extension://`, không ghim id; token quyết định. Ghi ở mục 1 điểm 7 và F1; unit F1 thử hai id bất kỳ. |
| M2 | Unit F1 thêm `Sec-Fetch-Site: same-site` → 403. |
| M3 | S3 đặt ngưỡng `maxTtfaIncrease` (cách suy ra nêu trong tiêu chí; mặc định đề xuất 25%, ghi rõ chưa có số đo). Perf F8 dẫn tới ngưỡng này. |
| M4 | Chạy `prototypes/p6-rerun/m4.py` (`m4.out`): 555/583 cặp ASR chồng; cắt `endS` tại start cue có chữ kế tiếp cho trung vị 1,76 s và 0 cặp chồng. Mục 2 chốt `endS = min(start + dDurationMs, start kế tiếp)`. E6, F3a, F3 cập nhật theo. |
| M5 | Live F1 so số giọng với danh sách SDK `vieneu` trả trong cùng môi trường, không với số file HF. |
| M6 | Live F2 poll `GET /v1/clips/{clipId}`. |
| M7 | Vẽ lại sơ đồ: cạnh spike → F đúng theo dòng "Phụ thuộc" (F1 chỉ chờ S3, S4, S7), có F2 → F6. Đã kiểm bằng script (mục Verification). |
| Loại của fable (iframe `allow="autoplay"`) | Không phải finding; thêm vào checklist S4 không đổi tiêu chí. Bỏ qua. |

## Thay đổi theo từng finding của interrogate vòng 1 (vòng 2 của plan)

| Finding | Câu trả lời đã đổi thế nào |
|---|---|
| B1 | Mục 1 điểm 7 và F1: Bearer là lớp xác thực chính; Origin chỉ kiểm khi có; thêm `Sec-Fetch-Site`. Unit của F1 có ca "không Origin + token đúng → 200". |
| B2 | Thêm PR **F3a** `feat(server)` làm `GET /v1/captions`. F3 phụ thuộc F3a. Bảng API có cột PR. |
| B3 | Mọi F (kể cả F1b, F3a mới) có đủ unit/live/perf; F1b, F11 ghi N/A perf kèm lý do. Ô perf nêu chỉ số, cách đo, baseline, ngưỡng fail. |
| B4 | Live của F1 đổi sang kiểm bằng HTTP (`curl`, `ss`). Ghép cặp tách thành PR **F1b** `feat(extension)`. F1b và F4 vào danh sách chờ duyệt. |
| B5 | Đồ thị và thứ tự merge thể hiện S3 → S7. R0 nêu nguồn fixture ban đầu (`prototypes/p5-ytdlp/subs.en.json3`, `s_iG9CE55wbtY.en-orig.json3`, json3 tổng hợp). S2 và F3 được sửa thư mục fixture. |
| B6 | F7 tách test công thức thuần (1e−9, hệ số thô) khỏi test clamp/setter; chọn một chế độ không marker `+0.001`; F7 phụ thuộc Q6. |
| N1 | E6: 584 cue có chữ, trung vị 3,52 s; 2,65 s ghi rõ là tính cả event xuống dòng. Output lưu `p6-rerun/e6.out`. |
| N2 | E2 ghi rõ dòng 523–524 là hai stream TTS, int8 0,58–0,67. Tranh CPU giữa TTS và tách nền đổi thành giả thuyết cho S3. |
| N3 | Sửa: server có sẵn có hàng đợi nhỏ và trả 429 khi vượt hàng đợi (dòng 385). |
| N4 | Mục 1 điểm 7: LNA chặn request của trang tới khi được cấp quyền. Kiến trúc ghi content script không gọi thẳng loopback. |
| N5 | Đường phát C ghi rõ không gửi được Bearer; nếu chọn C thì dùng URL ký HMAC, mặc định nghiêng về A/B. |
| N6 | Điểm 6 ghi Alt+D bị bỏ khi đăng ký trên Chromium 160 Linux. Q7 hỏi thẳng chọn phím nào. F5 phụ thuộc Q7. |
| N7 | Đổi thành "README không nhắc Metal/MPS/MLX", chưa kiểm VieNeu có tăng tốc trên Mac. |
| N8 | Thêm giả thuyết thứ ba (dạng request/client) cho E3/E4; S2 kiểm cả ba. |
| N9 | Thêm đoạn "Nhánh bỏ âm nền là lật `decisions.md:11`", nhắc lại ở S1, Q2, Q3. |
| N10 | Chạy lại E5, E7 và lưu output ở `prototypes/p6-rerun/`. Các chi tiết E4 không có file được ghi rõ là chỉ quan sát lúc chạy. |

## Verification

- Không có code nên không có test. Các phép thử đã chạy nằm ở bảng E1–E7. Output lưu dưới `prototypes/` (vòng 2 thêm `prototypes/p6-rerun/{run.txt,gtx.out,ytdlp.out,e6.py,e6.out}`). Ngoại lệ: các chi tiết E4 ghi là chỉ quan sát lúc chạy.
- Vòng 3: `python3 -I prototypes/p6-rerun/m4.py <3 file json3>` → `m4.out` (số liệu M4 ở E6). `python3 -I prototypes/p6-rerun/depcheck3.py plan.md` → `depcheck3.out`: 22 PR, 0 phụ thuộc đứng sau PR cần nó trong thứ tự merge, F1b có hai PR phụ thuộc trực tiếp (F3, F5), và F3, F4, F5, F6, F7, F9, F11 đều tới được F1b.
- Checkout không đổi: `git -C youtube-dubbing status --short` không in dòng nào, `git log --oneline` chỉ có `5f10065`.
- **Bản bổ sung:**
  - `sha256sum` hai file đầu vào khớp requirement. `cp` bản đã duyệt làm nền cho `plan.md` mới; trước khi sửa, sha256 là `3a6cd03d…`.
  - E8: `node prototypes/p7-remote/run.mjs <ext> <port> <v>` cho 4 biến thể, chạy hai lần. `summary.txt` của hai lần khớp nhau (`SAME_AS_RUN1`). Header gom bằng `python3 -I headers.py` → `headers.txt`.
  - E9: `node prototypes/p7-remote/run2.mjs` → `res-run2.json`. Đếm OPTIONS trong `reqs-maxage.jsonl`: `ext-nohp` 5 OPTIONS và 5 GET, `ext-hp` 0 OPTIONS và 5 GET.
  - `python3 -I prototypes/p7-remote/depcheck.py plan.md` → `depcheck.out`: 22 PR; 0 phụ thuộc đứng sau PR cần nó; F1b có hai PR phụ thuộc trực tiếp (F3, F5); F3, F4, F5, F6, F7, F9, F11 đều tới được F1b. Chạy cùng script trên bản đã duyệt cho 4 dòng kết quả giống hệt (`DEPS_UNCHANGED`).
  - `diff` bản đã duyệt với `plan.md`: mọi dòng bị sửa hoặc xoá đều thuộc một mục D1–D24.
  - Checkout vẫn sạch: `git -C youtube-dubbing status --short` không in gì, head `5f10065`.
- **Vòng rework của bản bổ sung:**
  - `sha256sum` hai file trong `run-plan2/` vẫn là `3a6cd03d…80cdf78` và `cbef683d…f3ec9fa8`. `cmp plan.md .agentflow/inputs/plan/plan.md` giống hệt trước khi sửa (sha256 `8efbc89d…ee853`).
  - E10a: `python3 -I srv.py 18950` (không Expose), `EXPOSE=1 … 18951`, `EXPOSE=1 ERRCORS=1 … 18952`, rồi `node hdr.mjs ../p7-remote/<ext> <base…>` cho `ext-nohp` và `ext-hp` → `prototypes/p8-rework/hdr.out` (8 dòng).
  - E10b: `node prototypes/p8-rework/classify.mjs <26 URL>` → `classify.out`. `getent ahostsv4 lap-330` → `100.87.109.69 lap-330.tailnet-example.ts.net`.
  - E10c: `bash prototypes/p8-rework/docker.sh` → `docker.out`.
  - (vòng rework 1) `python3 -I prototypes/p7-remote/depcheck.py plan.md` chạy lại sau khi sửa → `prototypes/p8-rework/depcheck.out`: 22 PR, 0 phụ thuộc đứng sau PR cần nó; `diff` với `p7-remote/depcheck.out` không ra dòng nào (`DEPS_UNCHANGED`). Thứ tự merge và đồ thị không đổi.
- **Vòng rework 2 của bản bổ sung:**
  - `sha256sum` hai file trong `run-plan2/` vẫn khớp requirement; `plan.md` trước khi sửa có sha256 `542f68ce…a5fa64` như interrogate ghi.
  - E11: `python3 -I publicurls.py tailscale 19101` → `urls-ts.out`, `python3 -I publicurls.py lan 19102` → `urls-lan.out`. Ba server `YD_BIND=0.0.0.0 python3 -I srv.py 1910{1,2,3}` với hai danh sách đó và không danh sách. `node sw.mjs ../p7-remote/ext-nohp <9 base>` → `prototypes/p9-host/sw.out`.
  - `python3 -I prototypes/p7-remote/depcheck.py plan.md` → `prototypes/p9-host/depcheck.out`: 22 PR, 0 phụ thuộc đứng sau PR cần nó; `diff` với `p8-rework/depcheck.out` rỗng (`DEPS_UNCHANGED`). Thứ tự merge và đồ thị PR không đổi.
  - Checkout vẫn sạch: `git -C youtube-dubbing status --short` không in gì, head `5f10065`.
