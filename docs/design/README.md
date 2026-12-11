# Thiết kế UI extension Lồng tiếng

Bản thiết kế bốn màn hình của extension: popup, nút và trạng thái trên player YouTube, kiểu phụ đề, trang cài đặt. Đây chỉ là bản vẽ, chưa phải code extension. Thiết kế này không chốt kiến trúc hay API: cổng `8765`, lệnh cài và địa chỉ `example.invalid` là chữ giữ chỗ, chờ kế hoạch kiến trúc chốt.

- Bố cục bám bản mẫu "YouTube Dubbing" v4.8: nút nằm bên trái nút tự phát trên thanh điều khiển, popup chia nhóm "Dịch" rồi "Giọng và phụ đề", phụ đề là chữ trên nền tối. Hình, icon, logo, tên và chữ đều vẽ và viết lại từ đầu.
- Tên "Lồng tiếng", màu ngọc và logo bong bóng thoại là bản tạm. Chủ dự án chốt lại (xem câu hỏi cuối `implementation.md` của run).

## Mở và chụp lại

Mỗi file HTML tự chứa: không CDN, không font tải ngoài, mở thẳng bằng trình duyệt. Trạng thái chọn bằng query string, ví dụ `player.html?state=stalled&view=shorts`.

Chụp lại toàn bộ ảnh trong `screens/` và kiểm tra lỗi console:

```sh
PLAYWRIGHT_CORE=/path/to/playwright-core CHROME=/path/to/chrome node docs/design/shoot.mjs
# chỉ kiểm tra lỗi console và request ra ngoài, không ghi ảnh:
PLAYWRIGHT_CORE=... CHROME=... node docs/design/shoot.mjs --check
```

`shots.json` liệt kê từng ảnh: file, query, khung nhìn. Script báo lỗi nếu trang có lỗi console, cảnh báo hoặc request không phải `file:`/`data:`. Ảnh được chụp trên Linux nên chữ hiển thị bằng Ubuntu Sans. Trên Windows, Chrome dùng Segoe UI, nên chữ sẽ hẹp hơn một chút.

## Màn hình và trạng thái

| Màn hình | File | Trạng thái (`?state=`) | Ảnh |
|---|---|---|---|
| Popup, 360×600 | `popup.html` | `dub`, `dub-on`, `subs`, `subs-on`, `ai`, `ai-nokey`, `server-off`, `first-run`, `not-youtube`; thêm `&full` để xem hết chiều cao | `screens/popup-*.png` |
| Nút + trạng thái, player thường 1280×720 | `player.html` | `off`, `on`, `preparing`, `warming`, `stalled`, `separating`, `err-server`, `err-translate`, `err-ai`, `no-subs`, `live` | `screens/player-normal-*.png` |
| Nút + trạng thái, Shorts 1280×720 | `player.html?view=shorts` | cùng 11 trạng thái | `screens/player-shorts-*.png` |
| Kiểu phụ đề | `subtitles.html` | `bilingual`, `translated`, `custom` (trên, vàng, 120%, nền 20%) | `screens/subtitles-*.png` |
| Cài đặt, kết nối server | `settings.html` | `ok`, `off`, `ai-error`, `clear-confirm`; `&tab=docker&scroll=install` | `screens/settings-*.png` |

Trạng thái trên player khớp danh sách yêu cầu:

| Yêu cầu | Trạng thái | Cách hiện |
|---|---|---|
| Tắt | `off` | Nút viền trắng, tooltip "Lồng tiếng: tắt · nhấn để bật · Alt+D" |
| Đang bật, phát bình thường | `on` | Nút nền ngọc, gạch chân; phụ đề song ngữ; vạch ngọc trên thanh tiến trình cho biết giọng đã sẵn sàng tới đâu |
| Đang chuẩn bị (dịch + tạo giọng câu đầu) | `preparing` | Vòng quay quanh nút; thẻ 2 bước "Dịch phụ đề 18/42", "Tạo giọng 5 câu tiếp theo 2/5"; video dừng |
| Sinh không kịp, video tạm dừng chờ | `stalled` | Thẻ giữa màn hình "Đang chờ giọng đọc, khoảng 3 giây", nút "Chỉ xem phụ đề" |
| Đang tách nền, tạm dùng tiếng gốc hạ nhỏ | `separating` | Viên thuốc góc trên "Đang tách nhạc nền 34% · trong lúc chờ, tạm vặn nhỏ tiếng gốc" |
| Lỗi: server local không chạy | `err-server` | Nút có chấm đỏ "!"; thẻ lỗi "Thử lại", "Cách bật server" |
| Lỗi: dịch lỗi (429) | `err-translate` | Thẻ "Google tạm chặn vì dịch quá nhiều", đếm ngược tự thử lại, "Dịch bằng AI" |
| Chưa hỗ trợ: không có phụ đề | `no-subs` | Nút mờ có gạch chéo; thẻ giải thích |
| Chưa hỗ trợ: livestream | `live` | Như trên, thanh điều khiển hiện "TRỰC TIẾP" |
| Thêm sau critique | `warming`, `err-ai` | Server đang nạp model; AI trả lỗi 401 |

Quy tắc hành vi đi kèm (bản vẽ tĩnh không diễn tả được):
- Thẻ trạng thái có nút đóng và đóng bằng Esc. Thẻ lỗi tự thu về chấm đỏ trên nút sau khoảng 8 giây. Thẻ "chưa hỗ trợ" chỉ mở khi người dùng bấm vào nút mờ.
- Viên thuốc tách nền tự ẩn sau 5 giây, hiện lại khi rê chuột lên nút. Khi tách xong thì báo "Đã tách xong nhạc nền" một lần.
- Thẻ lỗi dùng `role="alert"`; thẻ tiến trình dùng `role="status"`.

## Design token

| Nhóm | Token | Giá trị | Dùng cho |
|---|---|---|---|
| Chữ | `--font` | `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Ubuntu Sans", Roboto, Arial, sans-serif` | Toàn bộ UI, một họ chữ |
| | `--mono` | `ui-monospace, "Cascadia Mono", Consolas, "Ubuntu Mono", monospace` | URL, khoá, lệnh |
| | cỡ | 12 / 13 / 14 / 16 / 20 px (`--t-xs` … `--t-xl`) | nhãn phụ / control / thân / tên nhóm / tiêu đề trang |
| | độ đậm | 400 thân, 500 nhãn và nút, 600 tiêu đề và mục đang chọn | |
| Màu nền | `--bg` `--bg-2` `--bg-3` | `#ffffff` `#f3f6f5` `#e8eeec` | mặt chính / lớp phụ / rãnh segmented |
| Màu chữ | `--ink` `--ink-2` `--ink-3` | `#15201f` `#465452` `#5a6866` | chính / phụ / gợi ý (`--ink-3` đạt 5,8:1 trên `--bg`, 5,3:1 trên `--bg-2`) |
| Đường kẻ | `--line` `--line-2` | `#d6dfdd` `#e6ecea` | viền ô nhập / ngăn cách |
| Nhấn | `--accent` `--accent-hover` `--accent-weak` | `#0b7a6c` `#08665a` `#e0f1ed` | nút chính, mục đang chọn, trạng thái đang chạy |
| Trạng thái | `--ok`/`-weak` | `#15784a` / `#e3f3e9` | server chạy, kiểm tra thành công |
| | `--warn`/`-weak` | `#8f5300` / `#fcf0da` | dự phòng, chưa dùng |
| | `--danger`/`-weak` | `#b3312a` / `#fbe8e6` | lỗi, xoá |
| Trên player | `--glass` | `rgb(18 22 22 / .88)` + blur 10px | thẻ trạng thái, giống menu của YouTube |
| | `--accent-bright` | `#2fb39f` | vạch tiến trình, vạch "giọng sẵn sàng tới" |
| | `--danger-bright` | `#ff6b5e` | icon lỗi trên nền tối |
| Bo góc | `--r-sm` `--r-md` `--r-lg` `--r-pill` | 6 / 10 / 14 / 999 px | ô nhập, nút / segmented, banner / thẻ, popup / chip |
| Khoảng cách | bậc 4 px | 4, 8, 12, 16, 20, 24, 32, 40 | trong nhóm 6–8, giữa nhóm 12–16, lề trang 16 (popup) và 40 (cài đặt) |
| Viền focus | `--focus` | `0 0 0 3px rgb(11 122 108 / .32)` | mọi control khi focus bằng bàn phím |
| Phụ đề | mặc định | bản dịch trắng, đậm 500, cỡ 28px trên player cao 720px (3,9% chiều cao); câu gốc `#d4dad8`, cỡ 75%; nền `rgb(8 10 10 / .72)`; cách mép trên thanh điều khiển 6% | |

## Control và cài đặt trong bản ý tưởng

Nguồn: `idea-v2.md` và `decisions.md`. Tên khoá lưu trữ do kế hoạch kiến trúc chốt.

| Control | Màn hình | Cài đặt trong bản ý tưởng | Mặc định trong bản vẽ |
|---|---|---|---|
| Segmented "Google Translate / AI (tương thích OpenAI)" | Popup | Dịch: chọn trong popup, Google mặc định hoặc AI kiểu OpenAI | Google |
| Hộp "Model · Địa chỉ · Kiểm tra" và nút "Sửa" | Popup (AI) | AI: URL, key, model | lấy từ cài đặt |
| Câu "Phụ đề được gửi tới …" | Popup, Cài đặt | Lưu ý: phụ đề vẫn gửi tới nhà cung cấp dịch | luôn hiện |
| Segmented "Lồng tiếng + phụ đề / Chỉ phụ đề" | Popup | Hai chế độ | Lồng tiếng + phụ đề |
| Select "Giọng đọc" + nút nghe thử | Popup | Giọng mẫu có sẵn của VieNeu | Giọng mẫu 1 (tên tạm) |
| Thanh trượt "Tiếng gốc" | Popup | Âm lượng: âm gốc | 15% |
| Thanh trượt "Giọng đọc" | Popup | Âm lượng: âm dịch | 100% |
| Segmented "Song ngữ / Chỉ bản dịch" | Popup, Kiểu phụ đề | Phụ đề dịch: song ngữ hoặc chỉ bản dịch | Song ngữ |
| Vị trí Trên/Giữa/Dưới + "Cách mép" | Kiểu phụ đề | Phụ đề: chỉnh vị trí | Dưới, 6% |
| "Cỡ chữ" | Kiểu phụ đề | Phụ đề: chỉnh cỡ chữ | 100% |
| "Màu chữ" (4 màu + màu tuỳ chọn) | Kiểu phụ đề | Phụ đề: chỉnh màu | Trắng |
| "Độ đậm nền", thứ tự câu, cỡ câu gốc | Kiểu phụ đề | Mở rộng từ "chỉnh cỡ chữ, màu, vị trí" | 72%, bản dịch ở trên, 75% |
| Nút trên player, phím Alt+D | Player | Nút bật/tắt trên thanh điều khiển, phím tắt Alt+D | tắt |
| Thẻ "Đang chuẩn bị", "Đang chờ giọng đọc" | Player | Bắt đầu ngay khi bật, sinh trước; không kịp thì tạm dừng video | |
| Viên thuốc "Đang tách nhạc nền" | Player | Âm nền: lần đầu xem với tiếng gốc hạ nhỏ trong lúc tách | |
| Thẻ "Video này không có phụ đề", "Chưa hỗ trợ livestream" | Player | Không có phụ đề hoặc livestream: báo chưa hỗ trợ | |
| Trạng thái server, địa chỉ 127.0.0.1, cổng | Cài đặt, chip trên popup | Server chỉ nghe ở 127.0.0.1 | cổng 8765 (giữ chỗ) |
| Mục "Dịch bằng AI": địa chỉ API, khoá API, model, kiểm tra | Cài đặt | AI qua API kiểu OpenAI: URL, key, model | |
| "Bộ nhớ đệm": dung lượng, giới hạn, xoá | Cài đặt | Cache có giới hạn (chỉnh được), đầy thì xoá video lâu không xem | 10 GB |
| "Bật lại server", "Cài và gỡ server" theo tab macOS / Windows-WSL-Linux / Docker | Cài đặt | Cài một lệnh hoặc Docker trên máy CPU; Mac cài native; gỡ chỉ xoá model và cache của dự án | |
| Không có control: khớp nhịp | | Khớp nhịp tự động, có giới hạn | Chỉ nhắc trong câu gợi ý ở popup |

## Kết quả critique của impeccable

impeccable `critique` chạy theo đúng quy trình của nó: hai agent độc lập. Assessment A là đánh giá thiết kế theo rubric Nielsen, Assessment B là `impeccable detect` cộng kiểm tra trên trình duyệt. Run ủy quyền nên không hỏi chủ dự án ("Questions skipped: delegated run").

Điểm lần đầu (Assessment A): popup 25/40, player 26/40, kiểu phụ đề 26/36 (bỏ heuristic 9 vì không có luồng lỗi), cài đặt 27/40. A có 45 phát hiện: 5 P1, 21 P2, 19 P3, không có P0. B có 9 phát hiện của detector. Sau khi sửa, detector còn 6, cả 6 đều có giải thích ở bảng dưới. Không chấm lại điểm A.

### Detector (Assessment B)

| Rule | Chỗ | Xử lý |
|---|---|---|
| `low-contrast` 3,7:1 | `kbd` trắng trong nút chính popup | Đã sửa: nền `kbd` đổi sang `rgb(0 0 0 / .22)` |
| `low-contrast` 4,48:1 | mục đang chọn ở sidebar (cài đặt, kiểu phụ đề) | Đã sửa: chữ dùng `--accent-hover #08665a` |
| `cramped-padding` | `.vol` (popup), `.frame` (kiểu phụ đề), `.tabs` (cài đặt) | Giữ: đường kẻ giữa hai hàng thanh trượt, khung video tràn viền, tab dính đường kẻ dưới đều là chủ ý |
| `radial-halo` | `player.html` | Giữ: là cảnh video vẽ giả làm nền, không phải UI của extension |
| `icon-tile-stack` ×2 | khối trạng thái server (cài đặt) | Giữ: ô icon nằm cạnh tiêu đề trong lưới 3 cột. Detector đọc theo thứ tự DOM nên tưởng icon nằm trên |

### Đánh giá thiết kế (Assessment A)

Cột "Xử lý": **Sửa** là đã đổi trong HTML và ảnh; **Giữ** là cố ý không đổi, có lý do; **Hoãn** là chuyển cho chủ dự án hoặc kế hoạch kiến trúc.

| ID | P | Chỗ | Vấn đề | Xử lý |
|---|---|---|---|---|
| F1 | P1 | Alt+D mọi màn hình | Chrome/Edge trên Windows, Linux dùng Alt+D để chọn thanh địa chỉ | Hoãn: Alt+D là phím chủ dự án đã chốt. Extension nên đọc phím thật từ `chrome.commands` và hiện "Chưa gán phím" nếu trình duyệt giữ phím. Đã đưa vào câu hỏi cho chủ dự án |
| F2 | P1 | link "Cách bật server" | Mọi đường đều dẫn tới hướng dẫn cài, không có lệnh bật lại | Sửa: thêm mục "Bật lại server" (`#start`) đứng trước "Cài và gỡ", trạng thái `off` làm nổi mục này |
| F3 | P2 | popup, cài đặt | Chưa cài lần nào và server sập hiện giống nhau | Sửa: popup `first-run` "Chưa cài server local" với nút "Cách cài server" |
| F4 | P3 | nhãn hành động | Cùng một hành động có nhiều tên | Sửa: "Cách bật server" ở mọi chỗ; "Huỷ" đổi thành "Tắt lồng tiếng" |
| F5 | P3 | chip server, nhãn âm lượng | "Server chưa chạy" khẳng định nguyên nhân; "Âm gốc" / "tiếng gốc" lẫn lộn | Sửa: chip "Chưa kết nối server"; dùng "Tiếng gốc" thống nhất |
| F6 | P1 | popup `server-off` | Nút chính xám, không nói "Chỉ phụ đề" vẫn dùng được | Sửa: banner có nút "Dùng chỉ phụ đề", dòng lý do dưới nút xám. Điều này giả định chế độ chỉ phụ đề không cần server; nếu kiến trúc cho dịch đi qua server thì bỏ nút này |
| F7 | P2 | popup | Popup không phản ánh tab hiện tại | Sửa một phần: thêm `not-youtube`. Hoãn việc lặp lại trạng thái player trong popup cho bản sau |
| F8 | P2 | popup footer | "Tắt lồng tiếng" bị gán cứng, thiếu trạng thái chỉ phụ đề đang chạy | Sửa: thêm `subs-on` "Đang hiện phụ đề dịch" / "Tắt phụ đề dịch" |
| F9 | P2 | `.now-playing` | Nhãn bị xuống dòng | Sửa: nhãn không xuống dòng, chỉ tên video bị cắt |
| F10 | P2 | thanh trượt | "Âm dịch" không tự nhiên | Sửa: "Tiếng gốc" / "Giọng đọc" |
| F11 | P2 | popup AI | Chọn AI khi chưa có khoá; không thấy kết quả kiểm tra | Sửa: trạng thái `ai-nokey` và dòng "Kiểm tra: kết nối được, lúc 10:40" |
| F12 | P3 | thuật ngữ | "sinh giọng", "kiểu OpenAI", "Key" | Sửa: "tạo giọng", "AI (tương thích OpenAI)", "Khoá API"; giữ "Model" |
| F13 | P3 | `kbd` | 3,74:1 | Sửa (trùng detector) |
| F14 | P3 | segmented chế độ | Chữ đậm sát mép | Giữ tên "Lồng tiếng + phụ đề" vì đề bài đặt đúng tên này; nới padding |
| F15 | P1 | thẻ trên player | Không đóng được, che video | Sửa: nút đóng × (Esc). Quy tắc tự thu gọn và chỉ mở khi bấm ghi ở trên |
| F16 | P1 | Shorts `stalled` | Không có nút thoát | Sửa: hiện nút "Chỉ xem phụ đề" trên Shorts |
| F17 | P2 | `stalled` | Không có ước lượng thời gian; câu bị cắt | Sửa: "khoảng 3 giây", câu ngắn lại. Hoãn nút "Phát luôn với tiếng gốc": đổi quyết định "không kịp thì tạm dừng", nên để chủ dự án chọn |
| F18 | P2 | `preparing` | Câu sai khi bắt đầu giữa video; "Huỷ" mơ hồ | Sửa: "vài câu tiếp theo, khoảng 10 giây nữa"; nút "Xem phụ đề trong lúc chờ", "Tắt lồng tiếng" |
| F19 | P2 | viên thuốc tách nền | Màu cảnh báo cho tiến trình bình thường; câu gượng | Sửa: đổi sang màu ngọc, câu "trong lúc chờ, tạm vặn nhỏ tiếng gốc". Quy tắc tự ẩn ghi ở trên |
| F20 | P2 | `err-translate` | "(lỗi 429)" trong tiêu đề, phải nhớ đổi sang AI | Sửa: tiêu đề "Google tạm chặn vì dịch quá nhiều", mã lỗi xuống dòng phụ, nút "Dịch bằng AI", câu "Video vẫn phát với tiếng gốc" |
| F21 | P2 | bộ trạng thái | Thiếu lỗi AI, server đang nạp model, video chậm lại, quảng cáo, video tiếng Việt | Sửa: thêm `err-ai`, `warming`. Hoãn chỉ báo tốc độ, quảng cáo, video tiếng Việt: phụ thuộc kiến trúc |
| F22 | P2 | `no-subs`, `live` | Câu vụng, "kể cả phụ đề tự động" mơ hồ | Sửa: "(phụ đề tự tạo cũng được)" |
| F23 | P2 | tooltip `off` | Tooltip nêu trạng thái thay vì hành động | Giữ một phần: câu "Bật lồng tiếng (Alt+D)" trùng nguyên văn chữ của bản mẫu, nên dùng "Lồng tiếng: tắt · nhấn để bật" |
| F24 | P2 | nút mờ | 1,89:1, khó thấy | Sửa: viền 0,68, thêm gạch chéo |
| F25 | P2 | phụ đề Shorts | Song ngữ chiếm 4 dòng | Sửa: câu gốc trên Shorts giới hạn một dòng. Hoãn mặc định Shorts là "Chỉ bản dịch": câu hỏi cho chủ dự án |
| F26 | P3 | vạch "giọng sẵn sàng" | Không ai hiểu | Sửa: tooltip "Giọng đọc đã sẵn sàng tới 5:24" |
| F27 | P3 | nút lỗi | Chỉ khác nút tắt bằng màu | Sửa: chấm đỏ có dấu "!" |
| F28 | P3 | thẻ lỗi | `role="status"`, không có Esc | Sửa: thẻ lỗi `role="alert"`, nút đóng ghi Esc |
| F29 | P3 | tooltip Shorts | Bị cắt ở mép | Sửa: căn phải theo nút |
| F30 | P2 | cài đặt, cổng | Hai kiểu lưu; không nói phải đổi cổng ở server | Sửa: bỏ nút "Lưu cổng", thêm câu hướng dẫn |
| F31 | P2 | "Xoá toàn bộ bộ nhớ đệm" | Xoá ngay không xác nhận | Sửa: xác nhận tại chỗ (`clear-confirm`) nói rõ hậu quả |
| F32 | P2 | cài đặt `off` | Số liệu cache trông như mới | Sửa: "Số liệu lần cuối lúc 10:42", khoá control khi mất server |
| F33 | P3 | kết quả kiểm tra AI | Không có giờ | Sửa: thêm "lúc 10:40" |
| F34 | P3 | khối lệnh | Nút chép không đồng nhất; cắt chữ giữa từ | Sửa: một kiểu nút chép, lệnh gỡ Docker thành khối riêng, `overflow-wrap: anywhere` |
| F35 | P3 | tab Windows, Docker | Thiếu bước chờ tải model | Sửa |
| F36 | P3 | sidebar | Không theo vị trí cuộn | Sửa: thêm scroll-spy. Giữ khác bề rộng trang kiểu phụ đề (cần khung xem trước rộng) |
| F37 | P3 | sidebar | 4,48:1 | Sửa (trùng detector) |
| F38 | P2 | khung xem trước | Không thấy thanh điều khiển nên không đoán được vị trí; quy tắc lệch với player | Sửa: vẽ mờ tiêu đề và thanh điều khiển; "Cách mép" tính từ mép trên thanh điều khiển, mặc định 6% (khớp `bottom: 96px` ở player) |
| F39 | P2 | "Độ đậm nền" | Nền 0% thì chữ khó đọc | Sửa: dưới 40% tự thêm viền chữ |
| F40 | P2 | xem trước | Không có khung Shorts | Hoãn: bản sau |
| F41 | P2 | segmented đầu trang | Trông như tab nhưng là cài đặt thật | Giữ vị trí theo bố cục bản mẫu; thêm nhãn "Cách hiện (giống lựa chọn trong popup)" |
| F42 | P3 | ô màu | Viền 1,36:1 | Sửa: viền 1,5px màu `--ink-3` |
| F43 | P3 | "Cách mép" khi ở giữa | Bị khoá không lý do | Sửa: dòng "Không áp dụng khi phụ đề ở giữa" |
| F44 | P3 | "Đã lưu" | Tĩnh, không hoàn tác được khi khôi phục | Hoãn: thuộc hành vi lúc làm code |
| F45 | P3 | chữ trên trang | "ở cả hai chế độ", "72%" không rõ | Sửa: "khi lồng tiếng và khi chỉ xem phụ đề"; đổi tên thành "Độ đậm nền" |

## Open Design

- Project id: **`youtube-dubbing-ui`** (tên `youtube-dubbing-ui`, conversation `1af8921d-172b-4517-822e-7cf8ea633ddd`).
- Artifact: `popup.html`, `player.html`, `subtitles.html`, `settings.html`, mỗi màn hình một artifact, nội dung giống hệt file trong thư mục này.
- MCP `opendesign` của run không kết nối được, vì daemon không tự tìm thấy. Run đã gọi cùng MCP đó qua stdio với `OD_DAEMON_URL` trỏ vào bản web đang chạy. Chi tiết ở `implementation.md`.
