# Harness spike nguồn audio

Harness này đo khả năng lấy audio YouTube bằng yt-dlp phiên bản ghim `2026.12.06`, không cookie, tách riêng kết quả `home` và `oracle`, và chạy hai cấu hình JavaScript runtime: có Deno (`with-deno`) hoặc tắt mọi JS runtime (`without-deno`).

## Chuẩn bị

Trên Windows, thay `python3` bằng `py` hoặc `python` trong các lệnh dưới đây.

```bash
python3 spikes/audio-source/run_spike.py bootstrap
cp spikes/audio-source/videos.example.tsv spikes/audio-source/videos.local.tsv
```

Sửa `videos.local.tsv` thành 20 video của run chính thức. Cột `allow_download=yes` chỉ dùng khi video là của bạn hoặc giấy phép video cho phép tải. Một dòng phải là video tự đăng 10 phút có hai audio track. Đặt `expected_audio_track` bằng mã ngôn ngữ như `en` hoặc `en-US`, và nếu cần đặt `format_selector`, ví dụ `bestaudio[language=en-US]/bestaudio/best`.

Mỗi `video_id` và mỗi scenario chỉ xuất hiện một lần trong danh sách tương ứng. Muốn thử selector khác cho cùng video, chạy một run riêng. `offsets.local.tsv` lưu số đo tay cho từng lượt thành công. Nếu nhiều lượt thành công trùng khóa, harness từ chối tạo template hoặc áp offset. Mã ngôn ngữ ba chữ chưa có trong bảng quy đổi cho kết quả `null`, không phải sai track.

Nếu Deno không nằm trong `PATH`, truyền binary đã cài riêng:

```bash
python3 spikes/audio-source/run_spike.py run \
  --input spikes/audio-source/videos.local.tsv \
  --environment oracle \
  --deno-path /path/to/deno
```

## Chạy

Mặc định giới hạn lưu lượng: bỏ qua video dài hơn 180 s, truyền `--max-filesize 25M` cho yt-dlp, chạy tuần tự và nghỉ 5 s giữa hai video có truy cập mạng. Ví dụ dưới đây nâng trần lên 700 s. Video mẫu Big Buck Bunny dài 635 s.

```bash
python3 spikes/audio-source/run_spike.py run \
  --input spikes/audio-source/videos.local.tsv \
  --environment oracle \
  --scenarios with-deno,without-deno \
  --max-duration-s 700
```

Run chính thức trên máy nhà cần đủ file cho cả video 10 phút. Thêm `--pause-before-cleanup` khi chủ dự án muốn đo tay ngay trong run:

```bash
python3 spikes/audio-source/run_spike.py run \
  --input spikes/audio-source/videos.local.tsv \
  --environment home \
  --scenarios with-deno,without-deno \
  --full \
  --max-filesize 100M \
  --pause-before-cleanup
```

`--pause-before-cleanup` chỉ dừng sau một download đã qua kiểm tra container và, nếu có `ffprobe`, có ít nhất một stream audio. Harness in đường dẫn file tạm trên terminal, chờ nhấn Enter, rồi xóa file. Không bật cờ này cho run batch tự động.

## Đo đúng track và offset thủ công

`offset_ms` là timestamp của một âm thanh trong file trừ timestamp của sự kiện tương ứng trên hình, tính bằng ms. Ví dụ tiếng vỗ tay ở 120,080 s và hai tay chạm nhau ở 120,000 s cho offset +80 ms. Không dùng thời gian bấm Play trên hai cửa sổ để tính offset.

1. Chọn audio track trên player, xem ở phút 6 rồi tua về phút 2. Xác nhận player giữ đúng track sau seek. Bản khung chưa bật được lồng tiếng, nên đây chỉ là phép đối chiếu nguồn.
2. Khi harness đang pause, phát file audio tạm quanh phút 2 và phút 6. Xác nhận nội dung/ngôn ngữ khớp track vừa kiểm tra; `track_match` trong artifact chỉ so mã ngôn ngữ ffprobe của file thật với `expected_audio_track`, không thay thế việc nghe bằng tai.
3. Đối chiếu nhịp audio với hình ở cả hai điểm. Nếu hai điểm cho offset khác nhau, để trống `offset_ms` và ghi chú trong `note` thay vì nhập một số trung bình.
4. Ghi lại hai số đo cùng `video_id` và `scenario` trước khi nhấn Enter. Sau khi nhấn Enter, harness xóa file tạm và đi tiếp.

Sau run, dán đường dẫn in sau `JSONL:` vào biến `RUN` để tạo hoặc cập nhật template từ các lượt `status=ok`:

```bash
read -r -p "JSONL: " RUN
python3 spikes/audio-source/run_spike.py offsets-template \
  "$RUN" \
  --output spikes/audio-source/offsets.local.tsv
```

Mỗi dòng có khóa `run_id + environment + scenario + video_id`. Lệnh này giữ nguyên các dòng và số đo đã có, chỉ thêm khóa thành công mới. Ô `offset_ms` trống nghĩa là chưa đo và không ghi đè số đo cũ khi tổng hợp. Điền số đo rồi tổng hợp:

```bash
python3 spikes/audio-source/run_spike.py summarize \
  --offsets spikes/audio-source/offsets.local.tsv \
  "$RUN"
```

`offsets.example.tsv` ghi lại schema. `offsets.local.tsv` là file local và bị ignore.

## Ranh giới an toàn

- Harness luôn truyền `--ignore-config`, `--no-cookies` và `--no-cookies-from-browser`. Không có tùy chọn cookie, proxy, tài khoản hay impersonation. Download dùng `--retries 0` và `--fragment-retries 0` để không tự retry khi bị chặn.
- File media chỉ nằm trong `tempfile.TemporaryDirectory` và bị xóa khi xong một video. `.tools/`, `results/`, `media/`, `videos.local.tsv` và `offsets.local.tsv` bị ignore.
- JSONL và summary chỉ ghi `video_id`, trạng thái, lớp lỗi, thời gian, format file thật, metadata format đã chọn, số audio format, cảnh báo JS runtime và số byte. Lỗi subprocess được che URL, IPv4, IPv6 và thư mục home trước khi ghi.
- Nếu gặp `bot_check`, `cookie_required`, `http_403` hoặc `http_429`, run dừng ngay, không thử video hay scenario tiếp theo.
- `skipped_not_authorized` nghĩa là input không xác nhận quyền tải và metadata không ghi Creative Commons.
- `total_s` là thời gian metadata cộng tải audio-only container. Nó không gồm transcode, tách nền, hay phát thử. Thời gian của một lượt `error` là thời gian tới lỗi, không phải phép đo hiệu năng.
- Harness kiểm tra tối đa 64 byte đầu để nhận diện container. Nếu máy có `ffprobe`, summary dùng extension/container/codec/language của file thực tải. Nếu `ffprobe` xác nhận không có stream audio, kết quả là `error/no_audio_stream`, không phải `ok`. Nếu không có `ffprobe`, codec/language/duration file là chưa xác định.
