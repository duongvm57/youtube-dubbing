# Product

<!-- impeccable:product-schema 1 -->

> Nguồn: kickoff của requirement thiết kế UI (11/12/2026), `yd-notes/idea-v2.md`, `yd-notes/decisions.md`. Không có vòng phỏng vấn trực tiếp: node LOOP cấm tool hỏi người, nên mọi dòng dưới đây lấy từ văn bản chủ dự án đã chốt. Dòng nào là suy luận thì ghi "(suy luận)".

## Platform

web

## Users

Chủ dự án và vài người quen. Họ xem YouTube tiếng nước ngoài (chủ yếu tiếng Anh) trên Chrome hoặc Edge desktop và muốn nghe tiếng Việt. Họ tự cài extension bằng Developer mode và tự chạy server TTS trên máy mình, nên chịu được một bước cài đặt kỹ thuật (một lệnh hoặc Docker). Lúc dùng, họ đang xem video: chỉ muốn bấm một nút rồi xem tiếp, chỉ mở popup hay trang cài đặt khi cần đổi giọng, đổi nguồn dịch hoặc sửa lỗi server.

## Product Purpose

Lồng tiếng Việt trực tiếp lên video YouTube (video thường và Shorts) từ phụ đề có sẵn của video, kể cả phụ đề tự động. Bản dịch đi qua Google Translate (mặc định) hoặc một API kiểu OpenAI do người dùng tự cấu hình. Giọng đọc do VieNeu-TTS sinh trên server local ở `127.0.0.1`. Thành công nghĩa là bấm nút xong video phát tiếp với giọng Việt khớp nhịp, chỉ dừng chờ khi sinh không kịp, và người dùng luôn biết extension đang ở trạng thái nào.

## Positioning

Giọng đọc sinh hoàn toàn trên máy người dùng (VieNeu-TTS local), không qua server chung, không tài khoản, không gói trả phí. Phụ đề vẫn gửi tới nhà cung cấp dịch đã chọn.

## Operating Context

- Bề mặt: popup của extension (tối đa 600 px cao, khoảng 360 px rộng), nút và trạng thái gắn vào thanh điều khiển player YouTube (thường và Shorts), phụ đề overlay trên video, trang cài đặt mở trong tab riêng.
- Máy: Mac Apple Silicon và máy chỉ có CPU (Windows, WSL, Linux). Máy CPU tách nền chậm (Demucs khoảng 15 phút cho 10 phút audio), nên có công tắc tắt âm nền.
- Phím tắt bật/tắt: Alt+D.

## Capabilities and Constraints

- Hai chế độ: "Lồng tiếng + phụ đề" và "Chỉ phụ đề" (giữ tiếng gốc, đúng tốc độ, không chờ sinh giọng).
- Giọng: các giọng mẫu có sẵn của VieNeu.
- Âm lượng: thanh trượt âm gốc và âm dịch. Công tắc âm nền (bật/tắt tách nền).
- Phụ đề: song ngữ hoặc chỉ bản dịch; chỉnh phông, cỡ (%, mặc định 100%), màu chữ, độ dày, kiểu viền, màu nền, độ mờ nền, vị trí; áp dụng riêng cho dòng gốc và dòng dịch.
- Dịch AI là tính năng nâng cao: chưa cấu hình thì chỉ dùng Google và không hiện cảnh báo.
- Trạng thái phát cần hiển thị: tắt, đang phát, đang chuẩn bị, chờ sinh giọng (video tạm dừng), đang tách nền (tiếng gốc hạ nhỏ), lỗi server local không chạy, lỗi dịch (ví dụ 429), chưa hỗ trợ (không có phụ đề, livestream).
- Cache âm nền có giới hạn dung lượng chỉnh được, đầy thì tự xoá video lâu không xem.
- Chỉ tiếng Việt là ngôn ngữ đích. Mọi chữ trên UI bằng tiếng Việt.
- Chưa có: nhiều nhân vật, clone giọng, phụ đề AI, video cục bộ, livestream, Firefox/Safari.

## Brand Commitments

- Tên hiển thị: **DubFlow**. Logo tự vẽ, đơn giản.
- Màu chủ đạo: xanh lam. Không xanh lục, không xanh mòng két, không tím, không đỏ.
- Có dark mode cho popup và trang cài đặt.
- Bám bố cục của extension "YouTube Dubbing" v4.8 (vị trí nút, cách nhóm tuỳ chọn, kiểu phụ đề) nhưng tự vẽ lại hoàn toàn: không dùng ảnh, icon, logo, tên hay chữ của extension đó.

## Evidence on Hand

- Ảnh chụp bản mẫu v4.8: `yd-notes/ref-screens/01.png`–`08.png` (chỉ để tham khảo bố cục).
- Schema cài đặt của bản mẫu: `dubflow-reverse/reports/youtube-dubbing-storage-and-settings.md`.
- Không có ảnh chụp người dùng, số liệu hay lời chứng thực. Không bịa.

## Product Principles

1. Xem video là việc chính. Extension chỉ lên tiếng khi trạng thái đổi hoặc khi người dùng cần làm gì đó.
2. Luôn nói thật trạng thái: đang chờ gì, vì sao video dừng, lỗi ở đâu và cách sửa.
3. Mặc định chạy được ngay (Google Translate, giọng mẫu); phần nâng cao để sau một lớp.
4. Mọi thứ chạy trên máy người dùng; nói rõ dữ liệu nào rời khỏi máy (phụ đề gửi đi dịch).

## Accessibility & Inclusion

(suy luận) Tương phản chữ đạt WCAG AA ở cả sáng và tối; điều khiển dùng được bằng bàn phím; trạng thái không chỉ truyền bằng màu.
