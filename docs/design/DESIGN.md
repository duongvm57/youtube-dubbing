# DESIGN.md: DubFlow

Quyết định thị giác bền vững cho mọi bề mặt của extension DubFlow. Sự thật sản phẩm nằm ở [PRODUCT.md](PRODUCT.md), đồng bộ với [Product Decisions](../decisions.md) và [Plan](../plan.md). Danh sách màn hình, ảnh chụp và nguồn gốc Open Design nằm ở [UI Design](README.md).

## Thế giới

- **Mode:** Operate. Người dùng đến để làm một việc rồi quay lại xem video. Ưu tiên lướt nhanh, nhất quán, ít trang trí.
- **Luận đề:** extension nói thật nó đang làm gì. Mọi trạng thái là một chặng sáng lên trên cùng một "đường đi tín hiệu", thay cho spinner và mã lỗi chung chung.
- **Dấu ấn duy nhất:** đường đi tín hiệu `Phụ đề → Dịch → Giọng (server) → Nền → Loa` (chặng Dịch bỏ qua khi chọn phụ đề Việt có sẵn; nhãn chặng Giọng phản ánh server thực tế là hosted hay local; mock HTML/PNG cũ là snapshot còn ghi "Giọng (máy bạn)"). Một đường kẻ 1 px nối 5 nút tròn, cao khoảng 20 px. Dùng ở dòng server của popup, thẻ trạng thái trên player và trạng thái kết nối trong trang cài đặt.
- **Bố cục:** bám bản mẫu v4.8 (popup có header/dòng server/chân cố định, trang cài đặt có sidebar trái và cột thẻ giữa, nút player ở cụm phải). Không lấy màu, logo, icon hay chữ của bản mẫu.

## Bộ dấu của đường đi tín hiệu

| Trạng thái chặng | Dấu |
|---|---|
| Nghỉ | nút 6 px, viền 1 px |
| Đang chạy | nút 8 px tô `primary` |
| Đang chờ | nút 8 px tô `wait` (hổ phách) |
| Lỗi | nút 8 px viền đứt màu `error` |
| Bỏ qua | nút có gạch ngang |

Chỉ có hai cỡ nút: 6 và 8 px.

## Màu

| Token | Sáng | Tối | Dùng cho |
|---|---|---|---|
| `bg` | `#F4F6FA` | `#0F131A` | nền trang |
| `surface` | `#FFFFFF` | `#171C25` | thẻ, popup |
| `surface-2` | `#ECF0F6` | `#1F2531` | sidebar, ô nhập, vùng phụ |
| `border` | `#D8DEE8` | `#2B3341` | đường kẻ 1 px |
| `text` | `#141A24` | `#E7EBF2` | chữ chính |
| `text-muted` | `#5A6578` | `#9AA5B8` | chữ phụ |
| `primary` | `#2457D6` | `#6B9BFF` | nút chính, lựa chọn hiện tại, chặng đang chạy, chấm "đã nối" |
| `primary-hover` | `#1B46B4` | `#8DB2FF` | hover nút chính |
| `primary-soft` | `#E6EEFE` | `#1C2B4D` | nền mục đang chọn |
| `on-primary` | `#FFFFFF` | `#0B1020` | chữ trên nút chính |
| `wait` | `#A85F00` | `#F2B544` | chờ giọng, đang tách nền |
| `error` | `#C2352B` | `#FF8A80` | chỉ chữ và icon lỗi, không tô nền |
| `focus` | `#2457D6` | `#8DB2FF` | vòng focus 2 px |

Thẻ trạng thái trên player không đổi theo theme: nền `rgba(20,24,32,.88)`, tiêu đề `#FFFFFF`, chi tiết `#C9D1DE`, nhấn `#7FA8FF`, chờ `#F2B544`, lỗi `#FF8A80`.

Luật màu:
- Xanh lam cobalt là màu chủ đạo. Không dùng xanh lục, xanh mòng két, tím, và không tô nền đỏ (để không lẫn với YouTube).
- "Server đã nối" dùng chấm `primary`, không dùng xanh lục.
- Đỏ chỉ ở chữ/icon lỗi. Nút "Xoá bộ nhớ đệm" là nút viền với chữ `error`.

## Chữ

- Họ chữ: `system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif`. Không tải phông ngoài.
- Đơn cách, chỉ cho lệnh và địa chỉ: `ui-monospace, "SF Mono", "Cascadia Mono", Consolas, "Liberation Mono", monospace`.
- Thang (px/line-height): 11/16 chú thích · 12/16 nhãn phụ · 13/18 thân popup · 14/20 thân trang cài đặt · 16/22 tiêu đề nhóm · 18/24 tiêu đề trang · 20/28 tên sản phẩm.
- Độ dày: 400 thân, 500 nhãn và nút, 600 tiêu đề.
- Số đo (%, GB, số câu, timecode) dùng `font-variant-numeric: tabular-nums`.

## Khoảng cách, bo góc, bóng

- Lưới 4 px: 4, 8, 12, 16, 20, 24, 32, 40.
- Popup: rộng 360, cao tối đa 600; header 48, dòng server 36, chân 64; lề ngang 16, giữa nhóm 20, trong nhóm 12.
- Trang cài đặt: khung 1280×800, thanh trên 56, sidebar 220, cột nội dung tối đa 720, lề 32, giữa thẻ 24, đệm hàng 16×20.
- Bo góc: 6 ô nhập/menu/nút nhỏ · 8 nút chính/thanh chọn hai đoạn · 12 thẻ/nhóm/thẻ trạng thái player · 999 công tắc/chip/chấm.
- Bóng chỉ cho lớp nổi: `0 4px 16px rgba(15,19,26,.16)` (sáng), `0 4px 16px rgba(0,0,0,.5)` (tối). Bóng mép vùng cuộn của popup là dải gradient, không phải box-shadow.

## Chuyển động

150–200 ms cho đổi trạng thái. Vòng tiến độ "đang chuẩn bị" vẽ theo tiến độ thật, không quay vô hạn. Tôn trọng `prefers-reduced-motion`.

## Logo

Ô vuông bo 8 màu `primary` chứa hai vạch ngang lệch nhau (vạch ngắn mờ ở trên, vạch dài đậm ở dưới) gợi hai dòng phụ đề, có một chấm tròn ở đầu vạch dưới. Trên player vẽ đơn sắc trắng. Không tam giác play, không hình tròn đỏ, không tím.

## Nút trên player

Năm tín hiệu, không bao giờ dùng hai cái cùng lúc (trừ nhãn "Nền" ở trạng thái tách nền): gạch chân xanh lam (bật), vòng tiến độ (chuẩn bị), chấm hổ phách (chờ), dấu "!" viền (lỗi), icon mờ có gạch chéo (chưa hỗ trợ). Tooltip của nút hiện đúng phím tắt thực tế đang đăng ký (lead chọn mặc định `Ctrl+Shift+Y`, macOS là `Command+Shift+Y`, chờ kiểm ở spike; mock HTML/PNG cũ là snapshot còn ghi `Alt+D`). Thẻ trạng thái rộng 320 px, cao cố định, đặt cố định: player thường ở góc dưới phải ngay trên thanh tiến độ, Shorts ngay dưới cụm điều khiển trên. Thẻ không che phụ đề.

## Phụ đề

Mặc định: bản dịch `#FFFFFF` 400 không viền, dòng gốc `#D1D5DB` 400 viền bóng đổ, cả hai cỡ 100%; nền `#000000` độ mờ 75%; vị trí Dưới cách mép 10%; bản dịch nằm trên.
