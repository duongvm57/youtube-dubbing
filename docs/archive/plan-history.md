# Lịch sử rework của plan.md

Tách từ [`plan.md`](plan-before-cleanup.md) (bản trước lượt dọn docs). Các mã dạng D12, C1, M3, B4, N5 và nhãn "(Bổ sung)", "(Rework …)" trong thân bản đó trỏ tới các bảng dưới đây.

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

