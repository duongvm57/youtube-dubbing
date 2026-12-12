# Product

<!-- impeccable:product-schema 1 -->

> Nguồn ban đầu: kickoff thiết kế UI (11/12/2026), đã đồng bộ với quyết định mới của chủ dự án tại [Product Decisions](../decisions.md) và [Plan](../plan.md). Dòng nào là suy luận thì ghi "(suy luận)".

## Platform

web

## Users

Chủ dự án dùng cá nhân. Người dùng xem YouTube tiếng nước ngoài (chủ yếu tiếng Anh) trên Chrome hoặc Edge desktop, tự cài extension dạng unpacked bằng Developer mode và muốn nghe tiếng Việt. Khi hosted server sẵn sàng sau implementation, extension mặc định dùng hosted server. Chạy server local (một lệnh hoặc Docker) là tùy chọn và là cấu hình dùng khi dev. Lúc xem video, người dùng chỉ muốn bấm một nút rồi xem tiếp, chỉ mở popup hay trang cài đặt khi cần đổi giọng, đổi nguồn phụ đề/dịch hoặc chỉnh kết nối server.

## Product Purpose

Lồng tiếng Việt trực tiếp lên video YouTube (video thường và Shorts) từ phụ đề có sẵn của video, kể cả phụ đề tự động. Người dùng có thể chọn dùng phụ đề tiếng Việt có sẵn hoặc dịch từ phụ đề gốc bằng Google Translate (mặc định) hay một API kiểu OpenAI tự cấu hình. Giọng đọc do VieNeu-TTS sinh trên server đã kết nối (mặc định hosted server khi có sau implementation; server local ở `127.0.0.1` là tùy chọn và dùng khi dev). Thành công nghĩa là bấm nút xong video phát tiếp với giọng Việt khớp nhịp, chỉ dừng chờ khi sinh không kịp, và người dùng luôn biết extension đang ở trạng thái nào.

## Positioning

Extension dùng cá nhân với VieNeu-TTS, không tài khoản công khai và không gói trả phí. Mặc định dùng hosted server của dự án khi có sau implementation; server local trên máy người dùng là tùy chọn (dev dùng local). Dữ liệu phụ đề rời khỏi máy tới nhà cung cấp dịch đã chọn, và tới hosted server nếu không chạy local.

## Operating Context

- Bề mặt: popup của extension (tối đa 600 px cao, khoảng 360 px rộng), nút và trạng thái gắn vào thanh điều khiển player YouTube (thường và Shorts), phụ đề overlay trên video, trang cài đặt mở trong tab riêng.
- Máy: Mac Apple Silicon và máy chỉ có CPU (Windows, WSL, Linux). Máy CPU tách nền chậm (Demucs khoảng 15 phút cho 10 phút audio), nên có công tắc tắt âm nền và nút "Chuẩn bị trước" khi tách nền chậm hơn realtime.
- Phím tắt bật/tắt: lead chọn mặc định `Ctrl+Shift+Y` (`Command+Shift+Y` trên macOS), chờ kiểm ở spike; UI hiện đúng phím tắt thực tế đang đăng ký.

## Capabilities and Constraints

- Hai chế độ: "Lồng tiếng + phụ đề" và "Chỉ phụ đề" (giữ tiếng gốc, đúng tốc độ, không chờ sinh giọng).
- Giọng: các giọng mẫu có sẵn của VieNeu.
- Âm lượng và âm nền: thanh trượt âm gốc và âm dịch, công tắc bật/tắt tách nền, và nút "Chuẩn bị trước" nếu tách nền chậm hơn realtime.
- Nguồn lời thoại tiếng Việt: chọn phụ đề tiếng Việt có sẵn của video hoặc dịch từ phụ đề gốc bằng Google Translate (mặc định) hay API kiểu OpenAI. Dịch AI là tính năng nâng cao; khi chưa cấu hình thì dùng Google và không hiện cảnh báo.
- Phụ đề: song ngữ hoặc chỉ bản dịch; chỉnh phông, cỡ (%, mặc định 100%), màu chữ, độ dày, kiểu viền, màu nền, độ mờ nền, vị trí; áp dụng riêng cho dòng gốc và dòng dịch.
- Trạng thái phát cần hiển thị: tắt, đang phát, đang chuẩn bị, chờ sinh giọng (video tạm dừng), đang tách nền (tiếng gốc hạ nhỏ), lỗi không nối được server (hosted hoặc local), lỗi dịch (ví dụ 429), chưa hỗ trợ (không có phụ đề, livestream).
- Cache âm nền mặc định 5 GB, giới hạn dung lượng chỉnh được, đầy thì tự xoá video lâu không xem.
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
3. Mặc định chạy được ngay (hosted server khi có sau implementation, Google Translate, giọng mẫu); phần nâng cao để sau một lớp.
4. Nói rõ đang nối server nào (hosted hay local) và dữ liệu nào rời khỏi máy (phụ đề gửi đi dịch, và yêu cầu gửi tới hosted server nếu không chạy local).

## Accessibility & Inclusion

(suy luận) Tương phản chữ đạt WCAG AA ở cả sáng và tối; điều khiển dùng được bằng bàn phím; trạng thái không chỉ truyền bằng màu.
