Mình muốn bàn ý tưởng dự án youtube-dubbing trước khi tạo requirement. Bước này chưa viết code, chưa tạo gì trên m-loop.

## Ý tưởng
Extension Chrome/Edge (Manifest V3) lồng tiếng Việt trực tiếp lên video YouTube. Giọng đọc dùng VieNeu-TTS chạy trên một server local ở máy mỗi người. Hành vi tham khảo extension "YouTube Dubbing" v4.8. Bộ reverse hiện có phân tích snapshot v4.5.7 và chỉ dùng làm tài liệu: mình viết mới từ đầu, không lấy code.

- Người dùng: mình và vài người quen. Cài bằng Developer mode, không đưa lên store.
- Ngôn ngữ đích: chỉ tiếng Việt.
- Video: video thường và Shorts. Livestream báo chưa hỗ trợ.

## Bản đầu

### Extension
- Nút bật/tắt lồng tiếng trên thanh điều khiển player, phím tắt Alt+D.
- Nguồn lời thoại: phụ đề YouTube, kể cả phụ đề tự động. Video không có phụ đề thì báo "chưa hỗ trợ".
- Dịch: chọn trong popup.
  - Google Translate, mặc định. Nhờ bạn nêu rõ dùng API nào, người cài có cần key hay trả phí không, và báo gì khi dịch lỗi.
  - AI qua API kiểu OpenAI. Người dùng nhập URL, key, tên model.
  - Lưu ý: dù TTS chạy local, phụ đề vẫn được gửi tới nhà cung cấp dịch đã chọn.
- Hai chế độ:
  - "Lồng tiếng + phụ đề".
  - "Chỉ phụ đề": giữ tiếng gốc và đúng tốc độ mình đang xem, không chờ sinh giọng hay tách nền.
- Giọng: các giọng mẫu có sẵn của VieNeu, chọn trong popup.
- Lồng tiếng chạy ngay khi bật:
  - Server sinh trước các câu phía trước vị trí đang xem. Sinh không kịp thì video tạm dừng chờ.
  - Tua đến đâu thì ưu tiên câu ở đó. Dùng lại câu đã có nếu vẫn đúng bản dịch và giọng.
  - Câu thuộc vị trí cũ, dù về muộn, không được phát.
  - Mình pause thì video không được tự chạy lại.
- Khớp nhịp giống extension mẫu: câu tiếng Việt dài hơn câu gốc thì đọc nhanh hơn một chút, vẫn thiếu thì làm chậm video. Cả hai đều có giới hạn để không giật.
- Âm lượng: hai thanh trượt, âm gốc và âm dịch.
- Âm nền:
  - Lần đầu xem, mình vẫn xem với tiếng gốc hạ nhỏ trong lúc server tách nền. Khi nền ở vị trí đang xem đã sẵn sàng thì chuyển sang, kể cả khi mình vừa tua.
  - Lần sau xem lại cùng track: đoạn nào đã có nền thì dùng cache ngay.
  - Thời gian chờ dịch và sinh giọng tính riêng, không gộp với thời gian chờ nền.
  - Nhờ bạn chỉ rõ server lấy audio nguồn ở đâu.
- Phụ đề dịch: song ngữ hoặc chỉ bản dịch. Chỉnh được cỡ chữ, màu, vị trí.

### Server local
- Chạy VieNeu-TTS, chỉ lắng nghe ở `127.0.0.1`.
- Máy đích:
  - Mac Apple Silicon: cài native, vì Docker trên Mac không dùng được Metal/MLX.
  - Máy chỉ có CPU: Windows, Windows qua WSL, Linux.
- Cài và gỡ đều dễ: một lệnh, hoặc Docker trên máy CPU. Gỡ thì chỉ xoá thư mục model và cache của dự án, không đụng model dùng chung của app khác.
- Tách âm nền và cache. Cache có giới hạn dung lượng (chỉnh được), đầy thì tự xoá video lâu không xem.

## Để sau
- Nhiều nhân vật, mỗi người một giọng.
- Clone giọng.
- Phụ đề AI (nhận dạng giọng nói) cho video không có phụ đề.
- Phụ đề do người dùng tải lên.
- Video cục bộ.
- Tự lồng tiếng video tiếp theo.
- Bảng thuật ngữ cho dịch AI.
- Livestream.
- Firefox, Safari.
- Ngôn ngữ đích khác.

## Đã biết qua review (GPT-6.2 Astra + Gemini 4 Neon, review chéo)

Rủi ro, xếp theo thứ tự:
1. **Nguồn audio để tách nền.** Thu tab chỉ lấy được đoạn đã phát, tua là mất. yt-dlp vướng PO token, Deno và bot-check. Bản gốc nhanh vì backend của họ trả URL nhạc nền đã tách sẵn theo videoId; mình không có kho dùng chung như vậy.
2. **Phụ đề phía trước vị trí xem.**
   - YouTube Data API chỉ tải được phụ đề video của chính mình.
   - `/api/timedtext` đã có trường hợp trả về rỗng khi thiếu `pot`.
   - Phụ đề tự động bị cắt vụn và lặp chữ.
3. **TTS tranh CPU với tách nền.** RTF < 1 vẫn có thể dừng video, nếu thời gian dịch + sinh giọng dài hơn thời gian còn lại tới câu đó.
   - VieNeu v3 Turbo (Apache-2.0, ONNX): RTF 0,55–0,62 với FP32, 0,35–0,37 với INT8, đo trên i5 đời 12, nạp model khoảng 19 giây.
   - Giấy phép khác nhau theo từng artifact: 0.3B gốc là Apache-2.0, nhưng 0.3B Q4 GGUF là CC BY-NC.
   - Demucs trên CPU mất khoảng 15 phút cho 10 phút audio.
   - demucs-mlx nhanh 26–34× thời gian thực, nhưng mới đo trên M4 Max; M1–M3 chưa có số.
4. **Đồng bộ video + giọng + nền** khi tua, pause, quảng cáo, đổi tốc độ, đổi chất lượng, chuyển video kiểu SPA. Bản mẫu xoá hàng đợi nhưng không dừng tác vụ đang chạy.
5. **MV3 ↔ `127.0.0.1`.** Gọi qua extension context có host permission. Cần thử trường hợp Chrome hỏi quyền mạng nội bộ (LNA). Service worker dừng sau 30 giây rảnh, nên extension phải nối lại đúng job.
6. **Dịch**: lỗi 429, batch AI lệch thứ tự cue.
7. **Cài/gỡ trên nhiều hệ điều hành; dung lượng và tính đúng của cache.**

Spike đề xuất (làm ngay sau PR khung dự án):

| # | Spike | Dùng để |
|---|---|---|
| S1 | Nguồn audio: bật ở phút 6 rồi tua về phút 2 | Quyết định làm hay không |
| S2 | Phụ đề trước playhead, thử khoảng 15 video kênh khác. Ghi 3 nhãn: đọc được / không có track / có track nhưng lỗi | Quyết định làm hay không |
| S3 | So VieNeu v3 Turbo, v3 Nano, 0.3B, 0.5B và các model tách nền trên đúng các máy đích, chạy riêng rồi chạy đồng thời. Đo số lần và tổng giây video phải dừng | Chọn model |
| S4 | MV3 gọi `127.0.0.1`, vòng đời service worker, phát file nền lớn, Alt+D | Chốt kiến trúc extension |
| S5 | Đồng bộ 3 luồng bằng audio giả có trễ cố ý | Chốt cách lập lịch phát |
| S6 | Dịch theo batch bằng Google và bằng API kiểu OpenAI | Chọn provider dịch |

## Tài liệu tham khảo (trên runner)
- Reverse: `<dubflow-reverse>/reports/youtube-dubbing-{feature-parity,playback-state-machine,backend-contracts,storage-and-settings}.md`
- Bản review đầy đủ: `/home/me/yd-notes/{review-astra,review-neon,cross-astra,cross-neon}.md`

## Nhờ bạn
1. Phản biện ý tưởng và danh sách rủi ro/spike ở trên: còn thiếu gì, chỗ nào sai.
2. Đề xuất kiến trúc ngắn gọn: các thành phần, API giữa extension và server.
3. Chia thành requirement, mỗi requirement là một PR. Mỗi dòng gồm: tiêu đề, mô tả, tiêu chí xong đo được, phụ thuộc.
   - Requirement đầu là khung dự án cộng lệnh verify, làm theo `pstack-create-verification-skill`.
   - Các spike S1–S6 là requirement dạng điều tra, kết quả là số đo và khuyến nghị.
   - Requirement tính năng phải chờ kết quả spike liên quan.

Chưa viết code, chưa tạo gì.
