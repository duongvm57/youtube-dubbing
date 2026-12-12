# Spike phụ đề trên Chrome và Edge

Gate còn `INCONCLUSIVE` cho tới khi có đủ số đo trên YouTube thật.

## Chạy cả ma trận trên máy có trình duyệt

Dùng Linux desktop với Chrome Stable và Edge Stable, hoặc WSL2 ở chế độ mirrored với hai trình duyệt trên Windows. Cần Bash, Node.js 24, npm, Python 3.12 và uv hoặc python3-venv. Chạy từ gốc repo.

```sh
spikes/captions/run
```

Lệnh chuẩn bị yt-dlp trong môi trường riêng và Playwright theo lockfile của Verify. Phép đo dùng player YouTube và yt-dlp trên cùng máy, không phụ thuộc server Docker hoặc extension unpacked. Máy Linux không có desktop chỉ chạy được kiểm tra offline.

1. Trình duyệt mở bằng profile riêng. Hoàn tất màn hình đồng ý nếu có. Chỉ đăng nhập YouTube trong phiên `signed_in` khi chương trình yêu cầu. Giữ phiên `signed_out` ở trạng thái đăng xuất.
2. Chương trình kiểm tra danh sách mẫu trước khi đo và cố định 15 video trong `spikes/captions/local/matrix/videos.csv`. Không thay video giữa đợt. Giữ tab player ở phía trước, không tua, đổi track hoặc đổi video khi chương trình đang đo.
3. Mỗi lần nhập thành công ghi hai hàng vào `measurements.csv`. Khi bị ngắt, chạy lại cùng lệnh. Chương trình giữ số đo đã nhập và có thể mở lại các video đầu chuỗi SPA để khôi phục điều hướng. Nếu gặp chặn truy cập, dừng đợt đo và ghi nhận nguyên nhân trước khi chạy tiếp.
4. Xem báo cáo bằng `spikes/captions/run --report`. Khi trao đổi kết quả chỉ cần kết luận tổng thể, bảng ngưỡng và thông báo lỗi đã bỏ thông tin cá nhân. Giữ dữ liệu trong `local/`, không gửi profile, URL timedtext, cookie hoặc nội dung phụ đề.

Nếu trình duyệt cập nhật giữa đợt, giữ thư mục cũ làm bằng chứng và chuyển cả thư mục `local/matrix` sang tên khác trong `local/` trước khi đo lại từ đầu. Không ghép hai phiên bản vào một bảng.

## Điều spike cần trả lời

Theo mục "Spike phụ đề" trong `docs/plan.md`, cổng do lead chọn là: chọn trước 14 video có track và 1 ca đối chứng không có phụ đề; trên từng trình duyệt có đăng nhập, đọc được ít nhất 12/14 qua một trong hai nguồn và nhận đúng ca không có track. Chạy không đăng nhập để đối chiếu. Thiếu dữ liệu thì chưa kết luận, và lỗi tải không được tính là không có track.

Các test offline không gọi YouTube. Lệnh đo thật bên dưới gọi yt-dlp cho một video mỗi lần, không dùng cookie trình duyệt. Không commit dữ liệu thật.

## Tạo tác

| Đường dẫn | Vai trò |
|---|---|
| `spikes/captions/videos.template.csv` | Mẫu chọn 15 video, gồm 14 case `expected_track=yes` và 1 case `no`. Tag gợi ý phủ manual, ASR, nhiều ngôn ngữ, có tiếng Việt và Shorts. |
| `spikes/captions/measurements.template.csv` | Mẫu 120 hàng cho Chrome/Edge × đăng nhập/không đăng nhập × nguồn page/server × 15 video. |
| `spikes/captions/captions_spike.py` | Tạo mẫu, import JSON từng case, kiểm dữ liệu, tổng hợp ngưỡng 12/14 và ca không track trên signed_in, kết luận tổng thể, tính p50/p95, tự kiểm offline bằng dữ liệu tổng hợp. |
| `spikes/captions/test_import_concurrency.py` | Regression test subprocess cho import/init đồng thời, conflict và duplicate JSON key. |
| `spikes/captions/test_report_conclusion.py` | Regression test kết luận tổng thể qua report cho dữ liệu thiếu, signed_out thấp và signed_in fail. |
| `spikes/captions/.gitignore` | Chặn file CSV đã điền, thư mục `local/`, lock/temp file và report sinh ra bị commit nhầm. |

## Quy ước dữ liệu

`status` chỉ nhận một trong ba giá trị sau, hoặc để trống khi chưa đo:

| Giá trị | Nghĩa |
|---|---|
| `read` | Nguồn đọc được cue có chữ. |
| `no_track` | Nguồn xác nhận không có track phù hợp. Không dùng nhãn này cho request hỏng, timeout hay payload rỗng. |
| `track_error` | Có track nhưng không đọc được. `error_kind` là `0_byte`, `403`, `429` hoặc `other`. |

Script áp dụng các quy tắc sau cho từng browser ở trạng thái `signed_in`:

1. Một case có track được tính là đọc được khi ít nhất một trong hai nguồn `page` hoặc `server` có `status=read`.
2. Ca không track được tính là nhận đúng khi không nguồn nào `read` và ít nhất một nguồn `no_track`. Nếu một nguồn `no_track` còn nguồn kia `track_error`, script vẫn coi hệ thống nhận đúng ca đó nhưng vẫn giữ lỗi từng nguồn trong bảng chi tiết.
3. `track_error` không bao giờ được đếm là `no_track`.
4. Hàng thiếu `status`, thiếu `browser_version`, thiếu `video_ref`, thiếu `error_kind` của `track_error`, hoặc thiếu metric bắt buộc của `read` đều làm case đó incomplete.
5. Với `read`, `text_cue_count` và `segment_count` phải dương, và `segment_count` không được vượt `text_cue_count`. Vi phạm là lỗi dữ liệu, không phải một kết quả đo.
6. `video_ref` được chuẩn hóa về video id trước khi so trùng. Các dạng watch URL, Shorts URL, youtu.be và bare id của cùng một video đều bị chặn là trùng nhau.
7. Một browser chỉ được có một `browser_version` trong cùng CSV. Trộn version là lỗi dữ liệu.
8. Nếu còn case incomplete trong phạm vi `signed_in` hoặc thiếu một nhóm video bắt buộc theo Plan, gate của browser đó là `INCONCLUSIVE`. Chỉ khi dữ liệu signed-in đủ và phủ đủ nhóm, script mới trả `PASS` hoặc `FAIL` cho browser đó.
9. `signed_out` được tổng hợp cùng cấu trúc để đối chiếu, nhưng không tham gia ngưỡng PASS/FAIL của từng browser. Phần đối chiếu này vẫn là dữ liệu bắt buộc: kết luận tổng thể là `INCONCLUSIVE` khi thiếu bất kỳ dữ liệu bắt buộc nào trong ma trận 2 browser × 2 trạng thái × 2 nguồn trên 15 video, thiếu coverage, hoặc gate `signed_in` chưa kết luận.
10. Khi dữ liệu đã đủ, kết luận tổng thể là `PASS` khi cả hai gate `signed_in` đều `PASS`, và là `FAIL` khi một trong hai không đạt. Tỷ lệ `signed_out` thấp hoặc control `signed_out` sai không làm kết luận tổng thể `FAIL`.

Metric bắt buộc của một hàng `read` gồm `first_cue_latency_ms`, `next_minute_cue_ready`, `seek_timestamp_error_ms`, `text_cue_count` và `segment_count`. p50/p95 trong report dùng nearest-rank trên các hàng `read` của từng browser × auth × source.

## Quy trình đối chiếu từng bước khi cần điều tra

### 1. Tạo bản làm việc local

```sh
python3 spikes/captions/captions_spike.py init spikes/captions/local
```

Thư mục `spikes/captions/local/` đã bị ignore. Điền `videos.csv` trong thư mục đó. `measurements.csv` có thể điền tay hoặc nạp từng case bằng JSON như mục import bên dưới. Không copy file đã điền ra chỗ khác trong repo.

### 2. Chọn video trước khi đo

- Chọn đúng 15 video từ kênh khác. 14 video phải được xác định trước là có track, 1 video là ca đối chứng không có phụ đề.
- Bảo phủ tối thiểu manual, ASR, nhiều ngôn ngữ, có tiếng Việt và Shorts. Template đã gợi ý phân bố tag, nhưng chủ dự án có thể đổi tag cho khớp video thật.
- Điền URL hoặc video id vào `video_ref`. Script nhận bare id, watch URL, Shorts URL và youtu.be, rồi canonicalize để chặn chọn trùng cùng một video. Không chọn video private, video cần membership, hoặc video do chính dự án sở hữu trừ khi lead cho phép riêng.
- Không đổi danh sách giữa chừng trừ khi ghi lý do vào `notes`. Nếu một video chọn nhầm hóa ra không có track, không đếm nó là ca đối chứng trừ khi đã chọn trước cho vai trò đó.

### 3. Ghi môi trường

- Dùng Chrome Stable và Edge Stable thật trên máy người dùng. Ghi đầy đủ version từ trang thông tin của browser vào `browser_version` cho mọi hàng đã đo.
- Nếu kiểm thêm bản Stable liền trước, tạo một thư mục dữ liệu local riêng. Không trộn version trong cùng một CSV; script từ chối CSV có nhiều version cho cùng một browser.
- Dùng profile đã đăng nhập cho `signed_in` và profile đã đăng xuất cho `signed_out`. Không export, copy hay đọc cookie. Không dán URL signed timedtext hay response thật vào repo.

### 4. Đo từng ô browser × auth × video × source

Với nguồn `page`:

1. Mở video trong browser thật và chạy [probe trong trang](../../spikes/captions/probe/README.md) với `caseId` tương ứng trong `videos.csv`. Probe đọc player response và quan sát timedtext của player. Import JSON theo mục 6.
2. Bật track phù hợp. Với video có nhiều ngôn ngữ, ghi ngôn ngữ đã chọn vào `notes`.
3. Gán `read` chỉ khi payload có cue có chữ. Gán `no_track` chỉ khi player response xác nhận không có track phù hợp. Gán `track_error` khi track tồn tại nhưng payload 0 byte, bị 403, bị 429, hoặc lỗi khác.
4. Thử `tlang=vi` trên các case nhiều ngôn ngữ hoặc có track nguồn khác tiếng Việt. Ghi kết quả vào `notes` dưới dạng `tlang_vi=read`, `tlang_vi=no_track`, hoặc `tlang_vi=track_error:<lý-do>`.

Với nguồn `server`:

1. Chạy `server_probe.py` với Python 3, Node và yt-dlp `2026.12.06` trên máy đo. Dùng JSON của nguồn `page` để lấy case, browser và trạng thái đăng nhập của phiên đối chiếu. Runner lấy video ID từ `videos.csv`, không dùng cookie hay trạng thái đăng nhập của browser. Chọn `--kind manual` hoặc `--kind asr` và đúng mã track của yt-dlp (ví dụ `en-orig` nếu đó là track ASR gốc).

   Để đo playhead, giữ cùng tab, đúng track và bật phụ đề. Trên **cùng máy** với yt-dlp, chạy `const finishServer = window.__watchCaptionServer()` trong console sau khi probe trang hoàn tất. Không tua hoặc đổi video trong lúc lấy track. Chạy từ gốc repo, thay tên file local cho từng lần đo:

   ```sh
   python3 spikes/captions/server_probe.py spikes/captions/local spikes/captions/local/page.json \
     --lang en --kind manual --timing spikes/captions/local/timing.json > spikes/captions/local/server.json
   ```

   Khi có `timing.json`, chạy `await finishServer(JSON.parse(prompt("JSON timing")))` trong cùng console và dán nội dung JSON vừa tạo. Probe dùng mốc thời gian và cue của **nguồn server**, tự tua tới cue có khoảng trống, quan sát phụ đề player, khôi phục vị trí và tải JSON để import theo mục 6. Chỉ dùng file timing của chính lần đo này, không chia sẻ file đó (có video ID). Nếu không có track hoặc có lỗi, dùng `server.json` trực tiếp. Dừng nếu bị chặn; không tự thử lại. Nếu probe trang chưa có `status`, chưa dùng được JSON đó để nối hai phía.

   Cửa sổ lấy mẫu là 120 giây, chu kỳ 50 ms. Mẫu cách nhau từ 200 ms, đổi video, tua hoặc không quan sát được thời điểm vượt biên có thể làm thiếu dữ liệu. Không nhập `yes` hoặc `no` thay cho ô thiếu. Máy server và player khác nhau chưa được hỗ trợ đo đồng hồ ghép cặp.
2. Dùng cùng nhãn `read`, `no_track`, `track_error`. Không suy ra `no_track` từ lỗi mạng, lỗi bot-check, 403 hoặc 429.
3. Giữ response thật ngoài repo. Chỉ nhập nhãn, số đo và ghi chú ngắn vào CSV.

Với mỗi hàng `read`:

- `first_cue_latency_ms`: milliseconds từ lúc harness bắt đầu lấy nguồn đó tới khi cue đầu tiên có chữ được parse. Dùng một định nghĩa t0 thống nhất trong suốt đợt đo và ghi vào report cuối.
- `next_minute_cue_ready`: `yes` nếu trước khi playhead chạm biên phút tiếp theo đã có ít nhất một cue bắt đầu trong phút đó, ngược lại `no`.
- `seek_timestamp_error_ms`: sau khi tua, đo `video.currentTime - cue.startS` tại thời điểm cue đó xuất hiện, đổi sang milliseconds. Giữ dấu âm/dương.
- `text_cue_count`: số cue có chữ sau khi bỏ event chỉ có xuống dòng.
- `segment_count`: số segment sau khi chạy prototype gộp cue ASR của spike. Prototype này không thay và không sửa `json3ToCues` production.

Nếu harness chưa đo được một metric, để trống ô đó. Script sẽ đánh dấu thiếu thay vì suy đoán.

### 5. Kiểm SPA và giả thuyết 0 byte

- Chọn 5 video trong danh sách và điều hướng liên tiếp trong cùng tab YouTube, không reload document. Lặp cho từng browser và cả hai trạng thái đăng nhập. Ghi position trong chuỗi, video nào mất track hoặc lệch timestamp vào `notes` của hàng tương ứng.
- Khi timedtext trả 0 byte trong chạy tự động, tách bằng chứng cho ba giả thuyết: headed khác headless, IP/mạng khác nhau, và request shape khác request player thật. Chỉ ghi kết luận phân loại vào notes/report, không commit URL có chữ ký, cookie hoặc response thật.

### 6. Import kết quả từng case từ JSON local

Bộ thu số liệu có thể ghi một JSON cho mỗi lần đo một case trên một browser và một trạng thái đăng nhập, rồi nạp vào CSV:

```sh
python3 spikes/captions/captions_spike.py import-case spikes/captions/local spikes/captions/local/case-result.json
```

Schema ngắn:

```json
{
  "case_id": "<case-id>",
  "browser": "chrome",
  "browser_version": "<browser-version>",
  "auth": "signed_in",
  "sources": {
    "page": {
      "status": "track_error",
      "error_kind": "0_byte",
      "notes": "ghi chú ngắn"
    },
    "server": {
      "status": "read",
      "first_cue_latency_ms": 500,
      "next_minute_cue_ready": "yes",
      "seek_timestamp_error_ms": 8,
      "text_cue_count": 42,
      "segment_count": 17,
      "notes": "ghi chú ngắn"
    }
  }
}
```

`sources` có thể chỉ chứa `page` hoặc chỉ chứa `server`. Trong mỗi source chỉ `status` là bắt buộc; các field còn lại trùng tên cột trong `measurements.csv`. Field không quen thuộc bị từ chối để lộ lỗi chính tả. Import chỉ điền ô còn trống. Giá trị giống hệt được coi là idempotent. Nếu ô đã có giá trị khác, lệnh thoát lỗi, không ghi đè và không đổi `measurements.csv`.

`init` và `import-case` serialize toàn bộ transaction đọc-merge-validate-replace bằng OS file lock trên file ổn định `.captions.lock` trong thư mục dữ liệu. Lock dùng `fcntl` trên Linux/macOS và `msvcrt` trên Windows, nên OS tự nhả khi tiến trình chết. Mỗi lần ghi CSV dùng một temp file duy nhất trong cùng thư mục rồi replace nguyên tử. Khi hai import ghi xung đột cùng một ô chạy đồng thời, chỉ một lệnh thắng; lệnh sau đọc lại dưới lock, thấy conflict và thoát lỗi. JSON có key trùng ở mọi cấp, kể cả trong `sources.page` hoặc `sources.server`, bị reject trước khi chạm CSV.

### 7. Tổng hợp

```sh
python3 spikes/captions/captions_spike.py summarize spikes/captions/local > spikes/captions/local/summary.md
```

Đọc "Kết luận tổng thể" ngay đầu report trước. `INCONCLUSIVE` nghĩa là chưa đủ bằng chứng: đo bù ô thiếu trong toàn ma trận hoặc sửa coverage rồi chạy lại. Bảng "Ngưỡng signed_in theo browser" chỉ giải thích ngưỡng 12/14 và control trên `signed_in` của từng browser; nó không phải kết luận chung. Khi signed_out đã đầy đủ, tỷ lệ đọc thấp hoặc control sai ở signed_out chỉ là bằng chứng đối chiếu cho lead và không làm kết luận tổng thể `FAIL`. Các metric p50/p95 cũng là bằng chứng phụ, không phải kết luận tự động của script.

## Kiểm offline đã chuẩn bị

Lệnh tự kiểm không dùng network và chỉ tạo dữ liệu tổng hợp trong thư mục tạm:

```sh
python3 spikes/captions/captions_spike.py self-test
node --test spikes/captions/matrix.test.mjs
```

Kết quả hiện tại:

```text
self-test pass: chrome=PASS,edge=PASS
self-test fail: chrome=FAIL,edge=FAIL
self-test control-miss: chrome=FAIL,edge=FAIL
self-test missing: chrome=INCONCLUSIVE
self-test empty: chrome=INCONCLUSIVE,edge=INCONCLUSIVE
self-test fallback: chrome=PASS,edge=PASS
self-test browser-independent: chrome=PASS,edge=FAIL
self-test missing-required-group: chrome=INCONCLUSIVE,edge=INCONCLUSIVE
self-test zero-counts: rejected
self-test segment-overrun: rejected
self-test duplicate-video-refs: rejected
self-test mixed-versions: rejected
self-test import-case: fill, chặn ghi đè và chặn trộn version
```

Regression test kết luận tổng thể của report, race và duplicate JSON nằm riêng để có thể chạy lặp mà không làm chậm self-test tổng hợp:

```sh
python3 spikes/captions/test_report_conclusion.py -v
python3 spikes/captions/test_import_concurrency.py -v
```

Một bản template trống cũng đã được chạy thử qua `init` và `summarize`; cả Chrome và Edge đều ra `INCONCLUSIVE` trong bảng ngưỡng, và kết luận tổng thể cũng là `INCONCLUSIVE`, đúng yêu cầu không kết luận khi thiếu dữ liệu.

## Phần chưa làm trong đợt chuẩn bị này

- Chưa chọn video thật và chưa đo tay trên Chrome/Edge.
- Probe trang và runner yt-dlp mới được kiểm offline. Runner đo từ lúc gọi yt-dlp tới khi Node parse và gộp xong, không gồm kiểm phiên bản. Không sao chép số đo của nguồn `page` sang nguồn `server`. Khi không có cue phù hợp hoặc không thấy phụ đề hiện sau tua, offset vẫn để trống.
- Chưa thay fixture phụ đề của khung dự án bằng response trình duyệt thật. Việc này cần quyết định riêng vì repo hiện public và dữ liệu thật không được commit trong đợt này.
