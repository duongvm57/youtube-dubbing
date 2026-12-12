# Thiết kế UI DubFlow

Bộ thiết kế cho 4 bề mặt của extension DubFlow. Mọi màn hình do **Open Design** sinh (agent `antigravity`, model `gemini-4-neon-high`) trong project `youtube-dubbing-ui`. Không có chỉnh sửa tay sau khi lấy về: 4 file HTML trong thư mục này giống từng byte với file trong project Open Design lúc commit.

- `PRODUCT.md`: sự thật sản phẩm (người dùng, mục đích, ràng buộc), đã đồng bộ với [Product Decisions](../decisions.md) và [Plan](../plan.md).
- `DESIGN.md`: quyết định thị giác (thế giới, token, bộ dấu trạng thái, logo).
- `*.html`: mỗi màn hình một file tự chứa. Không CDN, không phông tải ngoài, mở thẳng bằng trình duyệt được.
- `screens/*.png`: 51 ảnh chụp, chụp từ chính các file HTML ở đây với `?capture=1`.

> Lưu ý snapshot: 4 file `*.html` và 51 ảnh `screens/*.png` là **snapshot** của đợt dựng Open Design ban đầu (chưa sinh lại), nên vẫn giữ vài nhãn cũ như phím tắt `Alt+D`, server local "máy bạn" hoặc địa chỉ mặc định `127.0.0.1:8765`, và chưa thể hiện lựa chọn dùng phụ đề Việt có sẵn hay nút "Chuẩn bị trước". Khi implement, lấy `PRODUCT.md`, `DESIGN.md`, bảng đối chiếu bên dưới cùng [Product Decisions](../decisions.md) và [Plan](../plan.md) làm chuẩn hành vi.

## Cách xem

Chọn trạng thái bằng hash: `popup.html#P3-dark`, `player.html#B5-shorts`, `subtitles.html#S2-light`, `settings.html#C4-dark`. Không có hash thì mở trạng thái đầu ở theme sáng.

Mỗi file có một bảng chọn trạng thái nằm **ngoài** khung màn hình, ghi nhãn "Công cụ xem trước, không thuộc thiết kế". Thêm `?capture=1` thì bảng này bị ẩn hẳn và trang chỉ còn khung màn hình ở góc (0,0). Mọi ảnh trong `screens/` chụp với `?capture=1`, nên không ảnh nào có thanh chuyển trạng thái.

## Màn hình và trạng thái

### 1. Popup (`popup.html`), 360×600, sáng + tối

| Mã | Trạng thái | Ảnh |
|---|---|---|
| P1 | Lồng tiếng + phụ đề, server đã nối, cuộn ở đầu, đã lưu | `popup-P1-light.png`, `popup-P1-dark.png` |
| P2 | Cuộn giữa thân (bóng mép trên và dưới), có thay đổi chưa lưu | `popup-P2-*.png` |
| P3 | Chỉ phụ đề: điều khiển lồng tiếng gom vào ô đứt nét, bị làm mờ | `popup-P3-*.png` |
| P4 | Không nối được server (snapshot cũ ghi "Server máy bạn không chạy" và lối tắt "Cách bật server ›") | `popup-P4-*.png` |
| P5 | Mở "Nâng cao": "Dịch bằng AI · Chưa cấu hình", không màu cảnh báo | `popup-P5-*.png` |

Header (48 px), dòng server (36 px) và chân (64 px) đứng yên; thân cuộn. Nút Lưu có 3 trạng thái: đã lưu (mờ), có thay đổi (nhấn được), đang lưu (có vòng quay; chỉ có trong HTML, bấm Lưu để xem). Dòng server phản ánh server đang cấu hình (mặc định hosted server khi có sau implementation, local tùy chọn, dev dùng local), và nguồn lời thoại cho phép chọn phụ đề Việt có sẵn hoặc dịch từ gốc bằng Google/AI.

### 2. Nút + trạng thái trên player (`player.html`), 1280×720

| Mã | Trạng thái | Tín hiệu trên nút | Ảnh |
|---|---|---|---|
| B0 | Tắt | icon trắng; tooltip hiện phím tắt thực tế (lead chọn `Ctrl+Shift+Y`, macOS là `Command+Shift+Y`, chờ kiểm spike; snapshot cũ ghi `Alt+D`) | `player-B0-normal.png`, `player-B0-shorts.png` |
| B1 | Đang bật, phát bình thường | gạch chân xanh lam; phụ đề song ngữ | `player-B1-*.png` |
| B2 | Đang chuẩn bị (dịch 48/148 câu, sinh giọng 3/6 câu đầu) | vòng tiến độ | `player-B2-*.png` |
| B3 | Sinh không kịp, video tạm dừng chờ câu 37 | chấm hổ phách; lớp mờ và icon phát ở giữa video | `player-B3-*.png` |
| B4 | Đang tách nền, tạm dùng tiếng gốc hạ nhỏ | gạch chân + nhãn "Nền" | `player-B4-*.png` |
| B5 | Lỗi: không nối được server (snapshot cũ ghi server local không chạy và nút "Cách bật server") | dấu "!"; nút "Tắt lồng tiếng", lối xử lý server, "Thử lại" | `player-B5-*.png` |
| B6 | Lỗi: Google Translate 429 | dấu "!"; nút "Tắt lồng tiếng", "Thử lại ngay" | `player-B6-*.png` |
| B7 | Chưa hỗ trợ: video không có phụ đề | icon mờ gạch chéo | `player-B7-*.png` |
| B8 | Chưa hỗ trợ: livestream | icon mờ gạch chéo; nhãn "TRỰC TIẾP" | `player-B8-*.png` |

Player thường: nút nằm ngay bên trái công tắc tự phát trong cụm phải. Shorts: nút nằm trong cụm điều khiển trên khung (quyết định 4). Thẻ trạng thái rộng 320 px, cao cố định, nằm cố định (góc dưới phải trên thanh tiến độ / ngay dưới cụm trên của Shorts) và không che phụ đề. Nếu tách nền chậm hơn realtime, bổ sung nút "Chuẩn bị trước" cho video (chưa có trong snapshot HTML/PNG cũ).

### 3. Phụ đề overlay (`subtitles.html`)

| Mã | Trạng thái | Kích thước | Ảnh |
|---|---|---|---|
| S1 | Bảng chỉnh, tab "Chỉ bản dịch", giá trị mặc định | 1280×800 | `subtitles-S1-light.png`, `subtitles-S1-dark.png` |
| S1b | Như S1, cuộn xuống: đủ nhóm "Kiểu bản dịch", "Nền chung", nút "Khôi phục mặc định" | 1280×800 | `subtitles-S1b-*.png` |
| S2 | Bảng chỉnh, tab "Song ngữ" đang chọn, đầu trang | 1280×800 | `subtitles-S2-*.png` |
| S2b | Như S2, cuộn xuống: thẻ "Kiểu dòng gốc" (#FFD27A, bóng đổ, 90%) và "Nền chung" | 1280×800 | `subtitles-S2b-*.png` |
| S3 | Overlay song ngữ, vị trí Dưới | 1280×720 | `subtitles-S3.png` |
| S4 | Overlay chỉ bản dịch, vị trí Dưới | 1280×720 | `subtitles-S4.png` |
| S5 | Overlay song ngữ, vị trí Trên, cỡ 130%, viền rõ | 1280×720 | `subtitles-S5.png` |

Khung xem trước đổi ngay theo mọi điều khiển. Nhóm theo quyết định 9: "Vị trí", "Kiểu bản dịch" (phông, cỡ %, màu, độ dày, kiểu viền), "Kiểu dòng gốc" (chỉ ở tab Song ngữ, có "Giống bản dịch" và "Thứ tự dòng"), "Nền chung" (màu nền, độ mờ nền). Cuối bảng có "Khôi phục mặc định". Trang cài đặt không có bảng phụ đề riêng: mục "Kiểu phụ đề" ở sidebar mở thẳng `subtitles.html`.

### 4. Trang cài đặt / kết nối server (`settings.html`), 1280×800, sáng + tối

| Mã | Trạng thái | Ảnh |
|---|---|---|
| C1 | Kết nối: đã nối (snapshot cũ minh họa local 127.0.0.1:8765, phiên bản, model, thiết bị) + công tắc Âm nền | `settings-C1-light.png`, `settings-C1-dark.png` |
| C2 | Kết nối: không nối được server (snapshot cũ minh họa các bước bật server local) | `settings-C2-*.png` |
| C3 | Dịch bằng AI · nâng cao: chưa cấu hình (URL, key ẩn, model) | `settings-C3-*.png` |
| C4 | Dịch bằng AI: kiểm tra lỗi "401" ngay dưới ô key | `settings-C4-*.png` |
| C5 | Bộ nhớ đệm: 2,1 GB / 5 GB, giới hạn, xoá | `settings-C5-*.png` |
| C6 | Cài đặt và gỡ server local (tùy chọn, dùng khi dev): tab Mac / Windows·WSL·Linux / Docker, lệnh gỡ | `settings-C6-*.png` |

Mặc định sau implementation là kết nối hosted server khi sẵn sàng; server local là tùy chọn và dùng khi dev. Trong snapshot HTML/PNG cũ, cổng `8765`, địa chỉ `127.0.0.1`, tên giọng "Ngọc Anh · Nữ · miền Bắc", "VieNeu-TTS", phiên bản server và mọi lệnh cài/gỡ là **dữ liệu mẫu** (có nhãn "mẫu"/"Lệnh mẫu" trên UI).

## Design token

Chi tiết và luật dùng ở `DESIGN.md`. Tóm tắt:

| Token | Sáng | Tối |
|---|---|---|
| `bg` | `#F4F6FA` | `#0F131A` |
| `surface` | `#FFFFFF` | `#171C25` |
| `surface-2` | `#ECF0F6` | `#1F2531` |
| `border` | `#D8DEE8` | `#2B3341` |
| `text` / `text-muted` | `#141A24` / `#5A6578` | `#E7EBF2` / `#9AA5B8` |
| `primary` / `primary-hover` | `#2457D6` / `#1B46B4` | `#6B9BFF` / `#8DB2FF` |
| `primary-soft` / `on-primary` | `#E6EEFE` / `#FFFFFF` | `#1C2B4D` / `#0B1020` |
| `wait` | `#A85F00` | `#F2B544` |
| `error` (chỉ chữ/icon) | `#C2352B` | `#FF8A80` |
| Thẻ trạng thái player | nền `rgba(20,24,32,.88)`, chữ `#FFFFFF`, chi tiết `#C9D1DE`, nhấn `#7FA8FF` | như sáng |

- **Chữ:** phông hệ thống (`system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", …`), đơn cách chỉ cho lệnh/địa chỉ. Thang 11/12/13/14/16/18/20 px; độ dày 400/500/600; số đo dùng `tabular-nums`.
- **Khoảng cách:** lưới 4 px (4, 8, 12, 16, 20, 24, 32, 40).
- **Bo góc:** 6 ô nhập/menu · 8 nút chính/thanh chọn · 12 thẻ/nhóm/thẻ trạng thái · 999 công tắc/chấm.
- **Bóng:** chỉ lớp nổi, `0 4px 16px` (sáng .16, tối .5).

## Nối control với cài đặt theo quyết định sản phẩm

Bảng này đối chiếu control UI với [Product Decisions](../decisions.md) và [Plan](../plan.md). Cột "Khoá tham chiếu" lấy tên trường tương ứng trong báo cáo reverse `youtube-dubbing-storage-and-settings.md` để làm mốc.

| Control | Màn hình | Cài đặt theo quyết định | Khoá tham chiếu (bản mẫu) | Mặc định |
|---|---|---|---|---|
| "Lồng tiếng + phụ đề" / "Chỉ phụ đề" | Popup | Hai chế độ | (không có khoá riêng) | Lồng tiếng + phụ đề |
| Giọng đọc + Nghe thử | Popup | Giọng mẫu VieNeu | `voice` | giọng mẫu đầu |
| Nguồn phụ đề / dịch | Popup | Chọn phụ đề Việt có sẵn hoặc dịch từ gốc bằng Google (mặc định) / AI kiểu OpenAI | `translateEngine` | Google Translate |
| Âm gốc | Popup | Hai thanh trượt âm lượng | `originalVolume` | 0% |
| Âm dịch | Popup | Hai thanh trượt âm lượng | `translationVolume` | 100% |
| Âm nền (công tắc) + nút "Chuẩn bị trước" | Popup, Cài đặt C1 (nút chuẩn bị trước chưa có trong snapshot cũ) | Bật/tắt âm nền; thêm nút "Chuẩn bị trước" nếu tách nền chậm hơn realtime | (mới) | Bật |
| Phụ đề: Song ngữ / Chỉ bản dịch | Popup, Kiểu phụ đề | Phụ đề song ngữ hoặc chỉ bản dịch | `bilingualSubtitleEnabled` | Song ngữ |
| Vị trí + Cách mép | Kiểu phụ đề | Chỉnh vị trí | `subtitleStyle.position`, `positionOffsets` | Dưới, 10% |
| Phông chữ, Cỡ chữ %, Màu chữ, Độ dày, Kiểu viền (bản dịch) | Kiểu phụ đề | Chỉnh cỡ chữ, màu; quyết định 9 | `subtitleStyle.fontPreset`, `textColor`, `fontWeight`, `edgeStyle` | Mặc định, 100%, #FFFFFF, 400, Không |
| Kiểu dòng gốc + "Giống bản dịch" | Kiểu phụ đề (Song ngữ) | Quyết định 9 | `bilingualSubtitleStyle.original.*`, `followTranslatedStyle` | #D1D5DB, 100%, 400, Bóng đổ |
| Thứ tự dòng | Kiểu phụ đề (Song ngữ) | Quyết định 9 | `bilingualSubtitleStyle.order` | Bản dịch ở trên |
| Màu nền, Độ mờ nền | Kiểu phụ đề | Nền chung, quyết định 9 | `subtitleStyle.backgroundColor`, `backgroundOpacity` | #000000, 75% |
| Kết nối server (URL, token / tùy chọn local) | Cài đặt C1/C2 | Mặc định hosted server khi có sau implementation; local tùy chọn, dev dùng local | (mới) | Hosted server khi có (dev dùng `127.0.0.1:8765` mẫu) |
| Địa chỉ API, Khoá API, Model | Cài đặt C3/C4 | AI qua API kiểu OpenAI: URL, key, model | (mới) | trống |
| Giới hạn bộ nhớ đệm (GB) + Xoá | Cài đặt C5 | Cache mặc định 5 GB, giới hạn chỉnh được, đầy thì tự xoá cũ | (mới) | 5 GB |
| Lệnh cài / gỡ | Cài đặt C6 | Server local tùy chọn (một lệnh hoặc Docker); gỡ chỉ xoá model/cache của dự án | (mới) | lệnh mẫu |
| Nút trên player + phím tắt | Player | Bật/tắt lồng tiếng; lead chọn `Ctrl+Shift+Y` (`Command+Shift+Y` macOS) chờ kiểm spike, UI hiện phím thực tế (snapshot cũ ghi `Alt+D`) | (không lưu) | Tắt |
| Chủ đề Sáng / Tối / Theo hệ thống | Cài đặt, Kiểu phụ đề | Quyết định 3 (dark mode) | (mới) | Theo hệ thống |

Khác với bản mẫu: cỡ dòng gốc mặc định 100% (bản mẫu 80%), theo cách đọc quyết định 9. Đây là câu hỏi mở cho chủ dự án.

## Critique của impeccable và cách xử lý

Critique chạy trên ảnh render ở đúng kích thước (360×600, 1280×720, 1280×800), đối chiếu `reference/craft-floor.md` và brief. Mọi điểm đã sửa đều sửa bằng lượt `start_run` tiếp theo trên cùng project, không sửa tay.

| # | Màn | Lỗi tìm ra | Xử lý | Run sửa |
|---|---|---|---|---|
| 1 | Popup | Thanh cuộn mặc định của trình duyệt, xám sáng trên nền tối | Thanh cuộn mảnh lấy màu `border`; thêm `::selection`, `caret-color` | `5f7fa434` |
| 2 | Popup | Chân popup nói "Đã lưu" hai lần (chữ trái và nút) | Nút giữ nhãn "Lưu" và bị vô hiệu khi đã lưu | `5f7fa434` |
| 3 | Popup | Dòng server ở P4 xuống 2 dòng, phá chiều cao cố định 36 px | Gộp thành một dòng "Không nối được server · Cách bật server ›"; thêm tên truy cập cho 5 chặng | `5f7fa434` |
| 4 | Popup | Bóng mép vùng cuộn ở P2 gần như không thấy | Dải 10 px rồi 16 px + đường kẻ ở mép, P2 cuộn đúng giữa | `5f7fa434`, `7bebf02d` |
| 5 | Popup | P3 cắt mất "(mẫu)" trong tên giọng; dòng mô tả Âm nền mồ côi một chữ | Giảm đệm ô đứt nét; `text-wrap: pretty` | `5f7fa434` |
| 6 | Player | Dòng gốc nằm trên bản dịch, trái mặc định "bản dịch ở trên" | Đảo thứ tự | `743f410d` |
| 7 | Player | Thẻ trạng thái đổi chiều cao theo trạng thái nên mép trên nhảy | Cao cố định theo trạng thái cao nhất (B5) | `743f410d` |
| 8 | Player | Tiêu đề B5 mồ côi chữ "bạn" | Rút tiêu đề còn "Không nối được server", chuyển "trên máy bạn" xuống dòng chi tiết | `743f410d` |
| 9 | Player | Shorts dùng lại cảnh ngang bị cắt, nửa dưới trống, có hình đèn giống thanh tua | Vẽ cảnh dọc 9:16 riêng (tay cầm que thăm dầu) | `743f410d` |
| 10 | Player | Nhãn "Nền" ở B4 chen vào cụm điều khiển, rồi sát mép dưới khung | Thành pill nhỏ, đặt ngay trên nút | `743f410d`, `fb25e297` |
| 11 | Player | Gạch chéo ở B7/B8 khó thấy | Gạch 1.5 px trắng 70% | `743f410d` |
| 12 | Player | Chi tiết B4 mồ côi "02:10" | Rút câu và `text-wrap: pretty` | `fb25e297` |
| 13 | Phụ đề | S2: khung xem trước dính đè lên đầu thẻ "Kiểu dòng gốc", có vạch 1 px thừa | Nền trang cho vùng dính, đệm dưới 16 px, bỏ vạch thừa | `709ce811` |
| 14 | Phụ đề | S5 mất hộp nền trong khi S3/S4 có | Áp "Nền chung" cho mọi overlay | `709ce811` |
| 15 | Phụ đề | Thanh tiến độ trên overlay màu xanh lam, khác player.html | Đổi sang trắng trung tính | `709ce811` |
| 16 | Phụ đề, Cài đặt | Hai shell lệch nhau (icon công tắc theme, icon sidebar); "Dịch bằng AI · nâng cao" xuống 2 dòng | Đồng bộ shell; mục sidebar một dòng | `709ce811`, `10256341` |
| 17 | Cài đặt | C2: tiêu đề lỗi xuống 2 dòng vì đường đi tín hiệu chen cùng hàng | Đường đi tín hiệu xuống dòng riêng, giống nhau ở C1 và C2 | `10256341` |
| 18 | Cài đặt | Chữ mồ côi ở C5, C6; ô "Giới hạn" rộng, số căn phải | `text-wrap: pretty`; ô 96 px, số căn trái, hậu tố "GB" | `10256341` |
| 19 | Cài đặt | C1 không cho biết lần kiểm tra gần nhất | Thêm "Kiểm tra lúc 14:32" | `10256341` |

### Vòng 2 (sau review ở head `ff6c8b1`)

| # | Màn | Lỗi tìm ra | Xử lý | Run sửa |
|---|---|---|---|---|
| R1 | Player | Gán `.hidden` lên `<svg>` (không có IDL `hidden`) nên vòng tiến độ (B2), dấu "!" (B5, B6), gạch chéo (B7, B8) luôn bị ẩn; nút trông như B0 | Helper `setHidden()` dùng `toggleAttribute('hidden')` thay mọi phép gán `.hidden`; `aria-label` của nút đổi theo trạng thái | `cb7bbc4e` |
| R1 | Popup | Cùng lỗi: vòng quay "Đang lưu", icon dừng của nút nghe thử không bao giờ hiện | Như trên | `a70fb03e` |
| R1 | Cài đặt | Cùng lỗi: icon mắt đóng của ô khoá API | Như trên | `e2c0f973` |
| R1 | Phụ đề | Cùng lỗi: icon phát/tạm dừng, bật/tắt tiếng ở overlay | Như trên | `52756c3a` |
| R2 | Cài đặt | Có trang "Kiểu phụ đề" thứ hai chỉ có Nhỏ/Vừa/Lớn (px) và công tắc song ngữ, trái quyết định 9 | Bỏ section; mục sidebar thành link sang `subtitles.html#S1-light` / `#S1-dark` theo theme | `e2c0f973` |
| F12 | Phụ đề | Ảnh S1/S2 không thấy đủ các nhóm chỉnh | S2 mở ở đầu trang (thấy tab "Song ngữ"); thêm S1b, S2b cuộn xuống | `52756c3a` |
| F11 | Phụ đề | Không có "Khôi phục mặc định" | Thêm nút cuối bảng | `52756c3a` |
| F20 | Phụ đề | Ô màu tối chìm vào nền tối | Viền 1 px màu `border` | `52756c3a` |
| Audit | Phụ đề | Thanh trượt chỉ cao 6 px, khó nắm | Vùng bấm cao 20 px, rãnh vẫn 6 px | `52756c3a` |
| Chữ | Phụ đề, Cài đặt | "Serif", "Model" chưa Việt hoá | "Có chân (Serif)", "Mô hình" | `52756c3a`, `e2c0f973` |
| F13 | Cài đặt | Placeholder ở C3 dùng phông đơn cách, trông như đã điền | Phông UI, màu `text-muted` | `e2c0f973` |
| F16 | Player | Chữ B4 lệch brief, "tới 02:10" rớt dòng | "Đang tách nền: tạm dùng tiếng gốc hạ nhỏ" / "nền sẵn sàng tới 02:10", giữ cụm giờ trên một dòng | `cb7bbc4e` |
| F5 | Player | B3 đang dừng mà giữa video hiện icon tạm dừng | Đổi sang icon phát | `cb7bbc4e` |
| F7 | Player | Thẻ lỗi B5/B6 không có lối tắt lồng tiếng | Thêm nút chữ "Tắt lồng tiếng" | `cb7bbc4e` |

Các ghi chú không chặn còn lại của review (F4, F6, F8, F9, F10, F14, F17–F19, F21–F23) chưa sửa ở vòng này.

Còn lại, có chủ ý:
- Thẻ trạng thái player **không** căn theo nút như brief ghi ("căn theo nút"): căn theo nút thì thẻ 320 px đè lên phụ đề ở giữa dưới, trái luật "thẻ không che phụ đề". Thẻ đặt ở góc dưới phải, sát cụm nút.
- Thẻ cao cố định nên ở B7/B8 có khoảng trống dưới đường đi tín hiệu. Đổi lại, khung không xê dịch khi đổi trạng thái.
- Bóng mép popup vẫn nhẹ ở theme sáng; thấy rõ hơn ở theme tối.

## Nguồn gốc Open Design

- Project: `youtube-dubbing-ui`. Conversation: `1af8921d-172b-4517-822e-7cf8ea633ddd`.
- Agent `antigravity`, model `gemini-4-neon-high` cho mọi lượt.
- Mỗi `start_run` của Open Design chạy một lượt lập kế hoạch rồi tự nối sang một lượt sản xuất; cả hai runId được ghi.

| Màn | Lượt | requestId | runId (kế hoạch → sản xuất) |
|---|---|---|---|
| Popup | Sinh | `56355908-b014-446d-bfde-f8ffb5d7e74f` | `4fa1480a-e530-47de-bc9b-ba582d4fc9e5` → `48e115d8-fc44-4728-acf9-a96734a8d539` |
| Popup | Polish 1 | `39c5d75f-a12c-4169-9819-a2f2a41c78e2` | `5f7fa434-2874-4cb6-9197-abe1b76a0dd8` |
| Popup | Polish 2 | `b6e452d0-e5bf-4839-a2bd-8fcae142be2b` | `7bebf02d-cc7c-4947-ac50-9d38bd087005` |
| Player | Sinh | `71733f82-3ae7-498f-894e-29cfb2946087` | `aa831a64-68c4-48f1-aa2e-2fcf5cf8423e` → `45924784-b61b-425b-8cc9-780e636d3361` |
| Player | Polish 1 | `a4fd98c8-93d1-4e43-a295-502bed82c05a` | `743f410d-289c-4501-a0ac-6e2490b507d3` |
| Player | Polish 2 | `2b6eb09d-478e-476a-b04d-c633b64e104f` | `fb25e297-dc54-4e76-8f4f-9cc51c93db31` |
| Phụ đề | Sinh | `ed290727-6128-4687-b7ee-9710d8061686` | `cc1050d2-eed8-4d4e-9768-14e10979da1b` → `dedc32a3-b876-4bee-86a6-bfee3c5cbe22` |
| Phụ đề | Polish 1 | `6f4a00f9-9364-44c6-9417-9fa490bc1d3a` | `709ce811-10d7-48d8-8078-7166543b788b` |
| Cài đặt | Sinh | `977f8b2b-f3aa-4fd6-8e9a-93d13d8f2dc6` | `9a36c92b-8d54-478c-96f0-e5808ead2ff5` → `0edc094a-3fa6-4908-937e-454c57c6ec20` |
| Cài đặt | Polish 1 | `0b485788-5201-449d-8626-3803ed0a52b9` | `10256341-b793-4b7f-8223-2fe842499bf2` |
| Popup | Polish 3 (vòng 2) | `1d022bf9-7a7e-48ec-9dbc-d3032d3a7bd9` | `a70fb03e-5d17-4ba4-86ca-6ffbc141c8ac` |
| Player | Polish 3 (vòng 2) | `9da5311a-813a-47b9-86fd-549204cad019` | `cb7bbc4e-60f1-474c-95fb-dbed581d619e` |
| Phụ đề | Polish 2 (vòng 2) | `bac42e0f-0372-4d63-b9e6-b3f27a3acb48` | `52756c3a-1d4f-4d2f-ae41-18aaef530f0c` |
| Cài đặt | Polish 2 (vòng 2) | `71740b43-ae80-44b9-b692-9bc1d4e156f0` | `e2c0f973-7d7b-4966-900e-a8ba25e98de7` |

Các lượt vòng 2 không tách kế hoạch/sản xuất: mỗi lượt tự `edit_file` đúng file của mình và kết thúc `succeeded`.
