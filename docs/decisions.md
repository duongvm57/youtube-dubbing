# Product Decisions

Chủ dự án chốt ngày 2026-12-11 và cập nhật ngày 2026-12-12. Các mặc định kỹ thuật do lead chọn nằm trong [Plan](plan.md).

- Sản phẩm: extension trình duyệt lồng tiếng Việt trực tiếp cho video YouTube, giống extension "YouTube Dubbing" v4.8 (Chrome Web Store id oglffgiaiekgeicdgkdlnlkhliajdlja), nhưng TTS là VieNeu-TTS (https://huggingface.co/pnnbao-ump/vieneu-tts, PyPI `vieneu`; 0.5B Apache-2.0, 0.3B CC BY-NC; có GGUF cho CPU; clone giọng).
- Bản phát hành ưu tiên hosted server của DubFlow, local là tùy chọn. Hosted server sẽ có sau khi implementation xong. Bản dev và Verify dùng local trong thời gian chờ.
- Trước mắt chỉ chủ dự án dùng, cài unpacked. Update sẽ có luồng riêng sau này, chưa làm phân phối cho người khác hay nút sao chép chẩn đoán.
- Máy đích: Oracle Cloud Free Tier ARM 4 core (Linux), Mac M1 Pro và Windows Ryzen 7 7840HS. Đo CPU trên Oracle và Windows; không suy hiệu năng máy này từ máy khác.
- Chấp nhận dùng yt-dlp cho audio và phụ đề dự phòng trong phạm vi cá nhân. Thử trên Oracle trước khi chọn nơi chạy hosted server. Không mặc định dùng cookie.
- Cho phép HTTP trong LAN với cảnh báo token truyền dạng rõ. URL public vẫn phải dùng HTTPS.
- Lời thoại nguồn: phụ đề YouTube (kể cả tự động). Không có phụ đề → báo chưa hỗ trợ.
- Dịch: cho chọn dùng thẳng phụ đề Việt có sẵn (manual hoặc ASR) hoặc dịch từ track gốc bằng Google Translate hay AI qua API kiểu OpenAI. Google là mặc định khi cần dịch. Cloud Translation Basic là phương án dự phòng nếu gtx thường xuyên bị giới hạn, không tự bật billing.
- Giọng: giọng mẫu có sẵn của VieNeu.
- Bắt đầu ngay khi bật, sinh trước phía trước playhead; không kịp thì tạm dừng video.
- Khớp nhịp bằng cách chỉnh cả tốc độ giọng và video, có giới hạn.
- Bản đầu có phụ đề song ngữ, kiểu chữ, chế độ chỉ phụ đề và âm nền tách trên server. Nếu CPU tách nền chậm hơn tốc độ phát, thêm nút **Chuẩn bị trước** cho từng video. Cache mặc định 5 GB, tự loại dữ liệu cũ.
- Trình duyệt: Chrome và Edge.
- Cài server: một lệnh hoặc Docker; gỡ dễ.
- Quan hệ với repo dubflow: làm mới; bản reverse ở <dubflow-reverse> chỉ là tài liệu tham khảo.
- Hỗ trợ Windows native, WSL, Linux và macOS Apple Silicon. Có Shorts, không có livestream.
