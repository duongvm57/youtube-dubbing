# Spike nguồn audio yt-dlp

Ngày chạy Oracle: 2026-12-12. Harness nằm ở [`spikes/audio-source/`](../../spikes/audio-source/). Mục tiêu là kiểm chứng yt-dlp phiên bản ghim, không cookie, có và không Deno, đủ tin cậy để server lấy audio nguồn hay không.

## Harness hiện tại

Phần này mô tả harness sau khi sửa các lỗi lead review. Lượt Oracle bên dưới là artifact gốc của lần chạy trước đó và không được chạy lại trong đợt sửa offline này.

- `run_spike.py bootstrap` tải yt-dlp `2026.12.06` theo nền tảng và xác minh SHA256 trước khi chạy.
- `run_spike.py run` luôn dùng `--ignore-config`, `--no-cookies`, `--no-cookies-from-browser`. Không có tùy chọn cookie, proxy, tài khoản hay impersonation. Download dùng `--retries 0` và `--fragment-retries 0` để không tự retry khi bị chặn.
- Hai scenario: `with-deno` bật duy nhất runtime Deno, `without-deno` truyền `--no-js-runtimes`.
- Input là TSV 20 dòng do máy chạy cung cấp, gồm `expected_audio_track`, `format_selector` và `allow_download`. Input không còn chứa `offset_ms`.
- Mặc định giới hạn lưu lượng: video tối đa 180 s, `--max-filesize 25M`, chạy tuần tự, nghỉ 5 s giữa hai video có truy cập mạng. Run chính thức dùng `--full`.
- File media chỉ nằm trong thư mục tạm và bị xóa sau từng video. `--pause-before-cleanup` là tùy chọn opt-in để chủ dự án nghe file tạm trước khi xóa.
- Harness đọc tối đa 64 byte đầu để nhận diện container. Nếu có `ffprobe`, nó probe file thực tải và báo extension/container/codec/language/duration của file đó. Metadata `requested_formats` chỉ còn là thông tin format yt-dlp đã chọn, không được dùng để suy ra format file hay `track_match`.
- Nếu `ffprobe` xác nhận file không có stream audio, kết quả là `error/no_audio_stream`, không phải `ok`. Nếu không có `ffprobe`, codec/language/duration file là chưa xác định.
- So khớp track dùng mã ngôn ngữ có cấu trúc, không substring trên `format_note`: `en` khớp `en-US`, `en-US` không khớp `en-GB` hay `fr`; file chỉ ghi `en` cho kỳ vọng `en-US` hoặc thiếu mã ngôn ngữ trả `null`/chưa xác định. Một số mã ISO 639-2 phổ biến như `eng` được chuẩn hóa về `en`.
- Offset tay nằm trong `offsets.local.tsv`, khóa theo `run_id + environment + scenario + video_id`. Chỉ lượt `status=ok` được nhận offset. Ô trống không ghi đè số đo cũ.
- Artifact chỉ ghi `video_id`, trạng thái, lớp lỗi, thời gian, format, số audio format, cảnh báo JS runtime và số byte. Lỗi subprocess được che URL, địa chỉ IP và thư mục home.
- Gặp `bot_check`, `cookie_required`, `http_403` hoặc `http_429` thì harness dừng toàn bộ run, không thử video hay scenario tiếp theo.
- `summarize` tách bảng theo `environment` (`home`, `oracle`) và `scenario`, ghi cả video thử thứ mấy gặp chặn, `js_runtime_warning` và số audio format trong metadata.

## Kết quả Oracle ARM

Môi trường đo: Oracle Cloud ARM64 Linux, yt-dlp `2026.12.06`, không cookie. Deno không được cài sẵn trong `PATH` khi bắt đầu run. Video thử là Big Buck Bunny bản Blender Foundation trên YouTube (`aqz-KE-bpKQ`), tác phẩm CC BY 3.0, `allow_download=yes`.

Lệnh đo của lần chạy gốc:

```bash
cp spikes/audio-source/videos.example.tsv spikes/audio-source/videos.local.tsv
python3 spikes/audio-source/run_spike.py run \
  --input spikes/audio-source/videos.local.tsv \
  --environment oracle \
  --scenarios with-deno,without-deno \
  --max-duration-s 700 \
  --max-filesize 25M \
  --sleep-between-s 2
```

| scenario | video_id | kết quả | lớp lỗi | metadata_s | total_s | đúng track | offset_ms | bytes |
|---|---|---|---|---:|---:|---|---:|---:|
| with-deno | aqz-KE-bpKQ | skipped | skipped_missing_deno |  |  |  |  | 0 |
| without-deno | aqz-KE-bpKQ | error | bot_check | 1,870 |  |  |  | 0 |

`without-deno` bị YouTube trả lỗi "Sign in to confirm you’re not a bot" ngay ở bước metadata của video đầu tiên. Harness dừng đúng thiết kế. Không có download nào xảy ra, nên chưa có giây đến đủ file, đúng track, offset hay dung lượng audio. Giá trị 1,870 s là thời gian tới lỗi trong một lượt chạy. Nó không phải thời gian metadata thành công, không phải phép đo hiệu năng và không có khoảng dao động. Không gặp `http_429`. Ngưỡng "số request liên tiếp trước 429" chưa đo được. Đây là một video thử đầu tiên, không phải bảng 20 video của Plan.

Mẫu này chỉ chứng minh một lượt metadata `without-deno` trên host Oracle cụ thể đã bị bot-check tại thời điểm đó. Nó không xác định nguyên nhân là loại IP datacenter, không suy ra tỉ lệ chặn của Oracle nói chung, và không chứng minh `with-deno` thành công hay thất bại. Sau lần chặn này worker không thử lại `with-deno` trên Oracle, vì điều kiện của spike là dừng khi bị chặn và không né giới hạn. Deno `2.9.9` chỉ được cài vào thư mục tạm để kiểm tra cú pháp `--js-runtimes deno:<path>` với `yt-dlp --version`. Không phát sinh request YouTube nào sau đó.

## Kết quả máy nhà

Chưa đo. Bảng này cố ý tách khỏi Oracle và cần chạy trên mạng nhà của chủ dự án.

| scenario | video_id | kết quả | lớp lỗi | metadata_s | total_s | đúng track | offset_ms | bytes |
|---|---|---|---|---:|---:|---|---:|---:|
| with-deno | chưa đo |  |  |  |  |  |  |  |
| without-deno | chưa đo |  |  |  |  |  |  |  |

Checklist tay tối thiểu cho video tự đăng 10 phút có hai audio track:

1. Đối chiếu track trên player ở phút 6 rồi tua về phút 2. Kịch bản bật lồng tiếng thật tại phút 6 chưa chạy được trên bản khung.
2. Xác nhận player vẫn giữ đúng audio track sau seek.
3. Khi harness pause trước cleanup, nghe file audio tạm quanh phút 2 và phút 6; xác nhận nội dung/ngôn ngữ khớp track đó.
4. Đo `offset_ms` theo quy ước `audio_time - video_time` ở cả hai điểm. Nếu hai điểm khác nhau, không nhập số trung bình; để trống và ghi chú để xem xét lại.
5. Điền offset vào đúng dòng `run_id + environment + scenario + video_id` trong `offsets.local.tsv`.

## Phân loại lỗi offline

Test offline kiểm cả mã ngôn ngữ chưa xác định, `video_id` trùng và việc từ chối áp offset cho hai lượt thành công cùng khóa. Các hành vi khác được kiểm tra:

- phân loại `bot_check`, `cookie_required`, `http_403`, `http_429`, `network_error` và `none`.
- `bot_check` thắng khi thông báo đồng thời khuyên dùng cookie, để harness không đổi sang hướng cookie.
- che mọi URL, kể cả signed URL, cùng IPv4, IPv6 và thư mục home trong lỗi subprocess.
- command luôn có `--ignore-config`, `--no-cookies`, `--no-cookies-from-browser`.
- `without-deno` có `--no-js-runtimes`, còn `with-deno` chỉ bật Deno.
- warning `No supported JavaScript runtime` được ghi vào `js_runtime_warning` sau khi che URL.
- file `videos.example.tsv` parse được.
- so khớp ngôn ngữ có cấu trúc: `en` không khớp `fr` chỉ vì chữ `en` nằm trong `French`; `en-US` phân biệt với `en-GB`; file chỉ ghi `en` cho kỳ vọng `en-US` hoặc thiếu language trả chưa xác định; `eng` chuẩn hóa thành `en`.
- chạy end-to-end offline với yt-dlp giả và ffprobe giả: file WebM thật có codec/language `opus/en-us` được báo theo file tải về, ngay cả khi metadata `requested_formats` nói `m4a/mp4a/fr`; `track_match` dùng language của file thật; media không còn trong artifact.
- ffprobe giả xác nhận không có stream audio thì kết quả là `error/no_audio_stream`.
- nhận diện container chỉ đọc header tối đa 64 byte.
- `--pause-before-cleanup` hiện prompt trước khi xóa file tạm.
- offset chỉ áp cho đúng lượt `status=ok` theo `run_id + environment + scenario + video_id`; lượt lỗi và scenario khác không bị áp; ô offset trống không ghi đè số đo cũ.
- `offsets-template` chỉ thêm khóa của lượt thành công và giữ các số đo cũ.
- summary tách `home` và `oracle`, đếm video thử thứ mấy gặp chặn, và cột format là extension/container/codec/language của file thực tải.
- run offline với yt-dlp giả bị `bot_check` chỉ ghi một dòng và không chạy video hay scenario tiếp theo.

## Giới hạn phép đo

- Một video CC không đủ để suy ra độ bền cho 20 video. Không suy ra tỉ lệ thành công từ mẫu này.
- Một lần `bot_check` không xác định nguyên nhân. Cần nhiều mẫu có kiểm soát mới được so sánh IP datacenter với mạng nhà.
- `total_s` của harness là metadata cộng tải audio-only container, không gồm transcode, tách nền hay phát thử. Không dùng nó để kết luận tốc độ tách nền. Thời gian của lượt `error` là thời gian tới lỗi.
- `track_match` chỉ so mã ngôn ngữ file với input. Nó không chứng minh nội dung giọng nói đúng; chủ dự án vẫn phải nghe checklist phút 6/phút 2.
- `offset_ms` không thể đo bằng yt-dlp. Harness chỉ giữ file tạm lâu hơn khi chủ dự án opt-in `--pause-before-cleanup`; phép đo vẫn là thủ công.
- ffprobe không có sẵn trên Oracle trong lần chạy gốc. Khi không có ffprobe, harness vẫn kiểm tra magic bytes nhưng codec/language/duration file là chưa xác định.
- tabCapture chưa chạy vì Plan chỉ xem đó là đối chứng và lượt Oracle đã dừng ở `bot_check`.

## Khuyến nghị và việc cần chủ dự án

1. Chủ dự án chạy run chính thức trên máy nhà với 20 video, gồm một video tự đăng 10 phút có hai audio track. Cài Deno trước khi chạy nếu muốn ma trận đủ hai scenario ngay từ video đầu:

   ```bash
   python3 spikes/audio-source/run_spike.py bootstrap
   cp spikes/audio-source/videos.example.tsv spikes/audio-source/videos.local.tsv
   # điền 20 dòng vào videos.local.tsv
   python3 spikes/audio-source/run_spike.py run \
     --input spikes/audio-source/videos.local.tsv \
     --environment home \
     --scenarios with-deno,without-deno \
     --full \
     --max-filesize 100M \
     --pause-before-cleanup
   ```

2. Đo khi harness đang tạm dừng, trước khi file bị xóa. Sau run, [tạo template và tổng hợp](../../spikes/audio-source/README.md#đo-đúng-track-và-offset-thủ-công) từ các số đo đã ghi.

3. Oracle chưa có kết quả `with-deno`. Giữ trạng thái `source_blocked` khi nguồn bị chặn như Plan. Một mẫu không đủ để xác định nguyên nhân hay tỉ lệ chặn.
