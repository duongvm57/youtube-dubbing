# Probe đo phụ đề trong trang

Probe này phục vụ phần đo nguồn `page` của Spike phụ đề. Nó là công cụ chạy tay tối giản trong console, không phải mã production, không làm lại gate, CSV hay runner server/yt-dlp.

## Tạo tác

| Đường dẫn | Vai trò |
|---|---|
| `caption-probe.js` | Script paste vào DevTools console trên trang player. Xuất một object JSON theo schema `import-case`: top-level `case_id`, `browser`, `browser_version`, `auth`, `sources.page`. |
| `offline-test.mjs` | Chạy harness tổng hợp trong Chromium headless, không gọi network. Kiểm ca track rỗng 0 byte, không track, 403, 429, fixture 195 cue, `tlang=vi`, gộp ASR chồng lặp, đo seek trên fixture thưa và chuỗi SPA 5 lần trong cùng document. |

## Kiểm offline

```sh
node spikes/captions/probe/offline-test.mjs
```

Kết quả kỳ vọng là dòng `offline probe: 19/19 case pass`. Fixture dùng đồng hồ ảo với timer mạng 25 ms, không phải latency YouTube.

Script tìm Chromium trong `CHROMIUM_BIN`, cache Playwright hoặc các đường cài phổ biến. Fixture chính là `extension/test/fixtures/captions/standard-10min.json3` đã có sẵn; harness không sửa fixture và không nhân bản converter production. Có thể xuất thử một payload synthetic đúng schema để kiểm import:

```sh
demo=$(mktemp -d)
python3 spikes/captions/captions_spike.py init "$demo"
case_id=$(awk -F, 'NR == 2 {print $1}' "$demo/videos.csv")
node spikes/captions/probe/offline-test.mjs --emit-json "$demo/page.json" "$case_id"
python3 spikes/captions/captions_spike.py import-case "$demo" "$demo/page.json"
python3 spikes/captions/captions_spike.py summarize "$demo"
```

Kết quả phải là `INCONCLUSIVE`: chỉ một nguồn của một video có số đo tổng hợp. Không nhập file demo vào bộ dữ liệu thật.

## Chạy tay trên trang player

1. Tự mở Chrome hoặc Edge thật, ở trạng thái đăng nhập mong muốn. Probe không đăng nhập, không đọc profile và không đọc cookie.
2. Mở video cần đo. Nên reload trang, để phụ đề tắt và chờ player sẵn sàng để phép đo latency không bị preload làm lệch.
3. Mở DevTools console và đặt cấu hình tối thiểu. Thay `<case-id>` bằng giá trị `case_id` tương ứng trong `videos.csv`:

```js
window.__CAPTION_PROBE_CONFIG__ = {
  caseId: "<case-id>",
  auth: "signed_in",
};
```

Có thể thêm `lang`, `kind`, `translationLanguage`, `download`, `measureSeek` và `restore`. Ví dụ thử dịch tiếng Việt:

```js
window.__CAPTION_PROBE_CONFIG__ = {
  caseId: "<case-id>",
  auth: "signed_in",
  lang: "en",
  kind: "asr",
  translationLanguage: "vi",
};
```

4. Paste toàn bộ `caption-probe.js` vào console rồi Enter. Script tự chạy một lần, in một dòng JSON và mặc định tải một file JSON local. Shape đúng schema import:

```json
{
  "case_id": "<case-id>",
  "browser": "chrome",
  "browser_version": "<browser-version>",
  "auth": "signed_in",
  "sources": {
    "page": {
      "status": "read",
      "error_kind": "",
      "first_cue_latency_ms": 500,
      "next_minute_cue_ready": "yes",
      "seek_timestamp_error_ms": 8,
      "text_cue_count": 42,
      "segment_count": 17,
      "notes": "..."
    }
  }
}
```

Có thể nạp file này bằng CLI chính thức của spike:

```sh
python3 spikes/captions/captions_spike.py import-case <thư-mục-dữ-liệu> <file-json-probe>
```

CLI yêu cầu `case_id`, `browser`, `browser_version`, `auth` và `sources.page.status` không rỗng. Nếu probe không xác định được status thì JSON vẫn giữ ô trống để không suy diễn; file đó chưa hợp lệ để import cho tới khi người đo xử lý theo quy trình của spike. Lệnh import chạy từ checkout có `spikes/captions/captions_spike.py`.

5. Với SPA, điều hướng trong cùng tab tới video tiếp theo, chờ player mới sẵn sàng rồi chạy lại bằng lệnh sau, đổi `caseId` từng video:

```js
window.__captionProbeRun({ caseId: "<case-id>", auth: "signed_in" });
```

Lặp đủ 5 video cho kịch bản SPA. Nếu cần giữ nguyên lựa chọn ngôn ngữ hoặc `tlang`, truyền lại các trường đó trong object cấu hình của từng lần gọi.

Nếu đổi video khi đang đo seek, probe không tua hay khôi phục trạng thái phát trên video mới. `seek_unmeasured=video_changed` nghĩa là chưa có số đo seek; quay lại đúng video và đo lại trước khi import.

## Định nghĩa số đo

- `t0` là lúc probe bắt đầu, trước khi gọi player API để bật track. `first_cue_latency_ms` là wall time tới lúc payload json3 parse xong và có cue có chữ đầu tiên.
- `next_minute_cue_ready` là `yes` khi payload sẵn sàng trước biên phút kế tiếp và trong phút đó có ít nhất một cue. Nếu playhead đã qua biên trước lúc payload sẵn sàng, ô này để trống.
- `seek_timestamp_error_ms` ưu tiên cue có ít nhất 1,2 giây trống phía trước. Nếu không có khoảng trống, probe phải quan sát đúng chữ của cue trước rồi đúng chữ cue đích trước khi nó kết thúc. Với nguồn server, chỉ đo lại khi cùng video, cùng case và các mốc thời gian khớp cặp cue gốc vừa đo trong trang. Chữ chỉ so sánh trong bộ nhớ, không xuất ra JSON. Không dùng lại offset của trang. Giá trị là `player.getCurrentTime() - cue.startS` khi caption xuất hiện, đổi sang milliseconds và giữ dấu. Không xác nhận được chuyển cue thì để trống.
- `text_cue_count` đếm event json3 có chữ sau khi bỏ event trống hoặc chỉ có xuống dòng. `endS` tạm thời áp dụng quy tắc trong Plan: cắt tại cue có chữ kế tiếp.
- `segment_count` là output của prototype gộp ASR trong probe, không phải converter production. Heuristic gộp theo dấu kết câu, khoảng lặng trên 0,8 giây, độ dài tối đa 8 giây và khử trùng lặp suffix-prefix theo từ.

## Giới hạn và ràng buộc dữ liệu

- Probe không tự gọi `fetch` hay XHR tới YouTube. Nó dùng player API để bật track; mọi request timedtext là request do player phát sinh. Probe không chủ động tải `baseUrl` và không đưa URL đó vào kết quả xuất ra.
- Probe chỉ quan sát response timedtext đi qua XHR/fetch sau khi script được paste. Request đã hoàn tất trước đó, request không qua hai API này, cache sẵn có hoặc preload của player đều có thể làm phép đo thiếu hoặc thấp hơn thực tế.
- Bản capture chỉ đọc metadata `lang`, `kind`, `fmt`, `tlang` và cờ hiệu diện của các tham số `v`, `pot`, `c`, `cver`, `sig`/`signature` từ URL timedtext để lọc và đối chiếu request shape. Nó không xuất URL, không xuất giá trị tham số hay chữ ký, không đọc header, cookie hay thông tin tài khoản, và không xuất nội dung phụ đề. Nội dung chỉ nằm trong bộ nhớ để đếm cue và gộp thử.
- Wrapper XHR/fetch vẫn nằm trong trang sau khi đo nhưng không còn listener nào sau khi lượt đo kết thúc. Reload trang nếu muốn loại bỏ hoàn toàn trước khi làm việc khác.
- Parser chỉ hỗ trợ payload json3. Payload XML/SRV hoặc lỗi parse được báo `track_error`/`other`, không suy diễn.
- Probe chỉ áp track một lần qua player API để không làm nhiễu latency. Nếu player đang nạp module captions và bỏ qua lệnh đó, kết quả có thể là `timedtext_timeout`; reload trang rồi chạy lại khi player đã sẵn sàng.
- `auth` và `case_id` do người đo cung cấp. Probe không suy ra trạng thái đăng nhập. `browser` và `browser_version` lấy trực tiếp từ User-Agent của browser đang chạy.
- Probe chỉ nhận response khớp video, ngôn ngữ, loại track và `tlang`. Nếu hết thời gian mà không khớp, kết quả là `track_error`, không dùng response khác thay thế. Nếu player chưa sẵn sàng, `status` để trống.
- Kết quả offline SPA là kiểm chứng cơ chế rerun trong cùng document bằng player giả. Nó không thay thế chuỗi SPA thật trên YouTube.
