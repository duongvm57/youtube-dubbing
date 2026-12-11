# Quyết định của chủ dự án (đã chốt qua phỏng vấn, 2026-12-11)

- Sản phẩm: extension trình duyệt lồng tiếng Việt trực tiếp cho video YouTube, giống extension "YouTube Dubbing" v4.8 (Chrome Web Store id oglffgiaiekgeicdgkdlnlkhliajdlja), nhưng TTS là VieNeu-TTS (https://huggingface.co/pnnbao-ump/vieneu-tts, PyPI `vieneu`; 0.5B Apache-2.0, 0.3B CC BY-NC; có GGUF cho CPU; clone giọng).
- VieNeu chạy server local trên máy mỗi người dùng (không có server chung). Máy: Mac Apple Silicon và máy chỉ CPU (không GPU).
- Người dùng: chủ dự án + vài người quen, cài unpacked, không lên store.
- Lời thoại nguồn: phụ đề YouTube (kể cả tự động). Không có phụ đề → báo chưa hỗ trợ.
- Dịch: chọn trong popup — Google Translate (mặc định) hoặc AI qua API kiểu OpenAI.
- Giọng: giọng mẫu có sẵn của VieNeu.
- Bắt đầu ngay khi bật, sinh trước phía trước playhead; không kịp thì tạm dừng video.
- Khớp nhịp: chỉnh tốc độ video như extension mẫu.
- Bản đầu có: phụ đề song ngữ + kiểu chữ, chế độ chỉ phụ đề, âm nền (tách local + cache theo video, lần đầu chờ).
- Trình duyệt: Chrome và Edge.
- Cài server: một lệnh hoặc Docker; gỡ dễ.
- Quan hệ với repo dubflow: làm mới; bản reverse ở <dubflow-reverse> chỉ là tài liệu tham khảo.
- (2026-12-11, sau review chéo) Máy CPU: Windows, Windows qua WSL, Linux. Có Shorts, không có livestream. Khớp nhịp giống mẫu: chỉnh cả tốc độ giọng và tốc độ video, có giới hạn. Cache có giới hạn dung lượng, tự xoá cũ.
