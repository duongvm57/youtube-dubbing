# Spike đồng bộ phát

Ngày đo: 2026-12-12. Mã nguồn prototype: `spikes/playback-sync/`. Kết quả raw: `spikes/playback-sync/results/playback-sync-results.json` (file generated, bị `.gitignore` của spike ignore).

## Phán quyết

Prototype đạt các invariant điều khiển trong harness ở lượt chạy cuối:

- clip/câu cũ bị phát sau seek hoặc SPA: **0** trên mọi scenario;
- tự resume sau khi người dùng pause trong lúc đang chờ clip: **0** trên 5/5 lần, kiểm bằng play-event của video/voice/background trong suốt khoảng user pause, không phải một snapshot;
- tắt dubbing khôi phục đúng `playbackRate`: **5/5** và `volume`: **5/5** trên mọi scenario;
- response cũ trong SPA xuất hiện đủ để kiểm tra race (`staleResponses=10`) nhưng không response nào được phát sai context (`staleClipPlays=0`);
- runner ghi evidence rồi validate: `validation.ok=true`, `failures=[]`; nếu validation fail thì process exit khác 0 sau khi đã ghi JSON.

Kết luận thiết kế: **vẫn giữ state machine theo `pausedBy` + `epoch` làm nền cho PR Scheduler**. Tuy nhiên phép đo direct mới thay đổi cách diễn giải chất lượng sync: wall-clock projection cũ chỉ đo control-plane scheduling, còn `voice.currentTime` cho thấy voice element chậm hơn video khoảng **100–116 ms theo signed mean**. Vì vậy không được dùng các boundary p95 nhỏ (18–57 ms) như bằng chứng lip-sync tốt; chúng chủ yếu chứng minh Scheduler cắt voice gần boundary. PR Scheduler phải xử lý startup/reporting latency của media element hoặc chuyển sang pipeline đo/pha trộn chính xác hơn.

## Phạm vi và cấu trúc

Prototype không có UI. Nó gồm:

- `run.mjs`: resolve ffmpeg đã cài, sinh media local nếu thiếu, mở HTTP server local, chạy Chromium headless qua Playwright, tổng hợp, validate và ghi JSON;
- `src/harness.html` + `src/harness.js`: rig không UI, expose `window.runPlaybackSyncScenario`;
- `src/scheduler.js`: prototype Scheduler;
- `src/scenario.mjs`: timeline cue, duration và latency giả;
- `src/validate-results.mjs`: gate evidence/invariant/series;
- `test/validate-results.test.mjs`: test gate trên dữ liệu lỗi giả và test exit code của `--validate-only`;
- `media/`: video/audio tổng hợp local.

## Setup checkout sạch

Không hardcode revision của browser/ffmpeg trong runner. Cài đặt chuẩn:

```bash
cd spikes/playback-sync
npm ci
npx playwright install chromium ffmpeg
```

Nếu Linux thiếu system dependency cho Chromium, cài theo lỗi của Playwright hoặc dùng lệnh cài deps tương ứng của Playwright (ví dụ `npx playwright install --with-deps chromium ffmpeg` trên môi trường cho phép package manager hệ thống). Sau đó:

```bash
npm test
npm run run -- --iterations 5
```

Thứ tự resolve ffmpeg của runner:

1. `PLAYBACK_SYNC_FFMPEG` hoặc `FFMPEG_PATH` nếu được đặt;
2. `ffmpeg` trên `PATH`;
3. ffmpeg do Playwright cài, tìm động trong cache suy ra từ `chromium.executablePath()`; không hardcode thư mục revision hay tên phiên bản.

`playwright` được pin trong `package-lock.json` để tái lập dependency JS. Version Chromium/ffmpeg trong phần môi trường là **runtime evidence được binary báo lại**, không phải hằng số trong benchmark.

## Môi trường máy dùng chung

Lượt chạy cuối ghi trong raw JSON:

- host: `oracle-vm`, Linux arm64, kernel `7.0.0-1013-oracle`;
- CPU: Arm Neoverse, 4 vCPU (model cụ thể ở `environment.cpuModel` trong JSON); RAM 23.973 MiB (~23,4 GiB);
- load average trước đo: `0,79 / 0,40 / 0,42`; sau đo: `0,61 / 0,49 / 0,45`;
- Node `v24.24.0`;
- Playwright runtime `1.65.2`;
- Chromium runtime `159.0.8154.6`, executable `/home/ubuntu/.cache/ms-playwright/chromium-1255/chrome-linux-arm64/chrome`;
- ffmpeg runtime `/home/ubuntu/.cache/ms-playwright/ffmpeg-1013/ffmpeg-linux`, version line `ffmpeg version n7.0.1-playwright-build-1013 Copyright (c) 2000-2024 the FFmpeg developers`, source `playwright-cache:ffmpeg-1013`.

Hash SHA-256 của các media chính trong lượt này:

- `fixture-video-low.webm`: `8cdcd9e34f5f4c3fa0ec116dfa3c40bfbfc7242aedf53ab42784b30f348740db`;
- `fixture-video-high.webm`: `28799fd791d326dd338d8125028c9a8a700ba20f3d5270d4f1e95a3c2aaa1b81`;
- `background.wav`: `61bfd48bf23db5dfb1f7344733bcd08b43d07942a9dadf1a2679784619111fc9`;
- `clips/fixture-spa-a/clip-0.wav`: `44e47ff60fb9abce25718d3b79022181feaa8a363d5d90c4d6dd92942fb8202d`.

## Fixture và mô phỏng

Media fixture:

- video WebM 17 s, 256×144, 5 fps, hai biến thể `low`/`high` cùng timeline nhưng khác chất lượng encode;
- voice là các file WAV sine 48 kHz, không phải giọng người;
- background là WAV sine 17 s;
- 6 cue cho mỗi chương trình, mỗi slot dài 1,8 s, bắt đầu ở 1,2/3,7/6,2/8,7/11,2/13,7 s;
- tỉ lệ `clipDuration / slot` là 0,86/1,12/1,28/0,94/1,38/1,04, buộc Scheduler phải khớp nhịp;
- latency response giả là 120–820 ms tùy clip, áp ở HTTP server local; lookahead của Scheduler là 3 s.

Các scenario:

1. `rate`: phát từ 1,0 s, đo hai cue đầu ở 1×, đổi user rate sang **1,5×**, đo các cue sau;
2. `seek`: tua liên tục tới 6,05 s, 11,05 s, 3,55 s, 8,55 s, mỗi lần cách nhau khoảng 2,1 s;
3. `pause-waiting`: bắt đầu ngay trước một cue có response chậm, vào `waitingForDub`, người dùng pause khi clip chưa ready, clip ready trong lúc user pause, sau đó user play;
4. `ad`: bật lớp mô phỏng `ad-showing` giữa clip, giữ khoảng 950 ms rồi tắt;
5. `quality`: thay `video.src` từ low sang high trong lúc clip đang chạy, restore vị trí với một discontinuity cố ý **+40 ms**;
6. `spa`: đổi chương trình từ `fixture-spa-a` sang `fixture-spa-b` khi request clip cũ đang pending.

## Đo thật và mô phỏng

**Đo trong browser thật**

- Chromium/Playwright thật decode và phát video/audio bằng media element;
- trạng thái `paused`, play event, `currentTime`, thay đổi `playbackRate`, seek và race `play()`/`pause()` đều là hành vi browser thật;
- HTTP server thật phục vụ media và clip, có đếm request/byte/lỗi;
- Scheduler chạy trong page context giống cơ chế content script ở mức event loop/timer.

**Mô phỏng hoặc projection**

- media là tổng hợp local, không phải YouTube thật;
- latency clip là delay cố ý phía server fixture, không phải mạng/backend thật;
- quảng cáo chỉ là trạng thái `ad-showing` giả; đổi chất lượng là reload `video.src` cố ý; SPA là đổi chương trình fixture;
- browser chạy headless với `--mute-audio`; không có micro/loopback và không đo acoustic output;
- `voiceInstantErrorMs` là projection bằng wall-clock nội bộ của Scheduler (`voiceWallMs`) so với tiến độ video;
- `voiceDirectErrorMs` đọc trực tiếp `voice.currentTime`, nhưng vẫn là media-element clock chứ không phải acoustic output;
- `voiceBoundaryErrorMs` vẫn là metric cũ theo wall-clock projection; trong harness này tất cả boundary đều do Scheduler cắt ở `outside-cue`, không phải event `ended` tự nhiên.

Vì vậy cần đọc ba lớp số liệu tách biệt: projection cho control-plane, direct cho media-element clock, background cho hai element độc lập. Không lớp nào là chứng nhận lip-sync nghe được.

## Định nghĩa phép đo

Trích từ runner:

- `voiceBoundaryErrorMs = videoRemainingMs - voiceRemainingMs` tại boundary cue; `voiceRemainingMs` theo wall-clock projection; báo cáo abs cho p50/p95;
- `voiceInstantErrorMs = voiceWallMs - (video.currentTime - clip.startS) / video.playbackRate * 1000` tại sample 75–100 ms; đây là projection cũ;
- `voiceDirectErrorMs = (voice.currentTime - ((video.currentTime - clip.startS) / video.playbackRate) * voice.playbackRate) / voice.playbackRate * 1000`; dương nghĩa là voice đi trước video; báo cáo abs cho p50/p95;
- `backgroundErrorMs = (video.currentTime - background.currentTime) / video.playbackRate * 1000` tại sample 75–100 ms; dương nghĩa là video chạy trước nền.

Percentile dùng nearest-rank trên toàn bộ sample gộp của 5 iteration. `n` trong bảng là số sample gộp, không phải số iteration. Phép direct giả định `playbackRate` không đổi trong thân một clip; trong harness rate đổi ở khoảng ngoài cue nên giả định này đúng cho dữ liệu hiện tại.

## Kết quả hình–giọng

| series | boundary n | boundary p50/p95 ms | projection n | projection p50/p95 ms | direct n | direct p50/p95 ms | direct signed mean ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| rate trước 1,5× | 10 | 15,3 / 27,3 | 225 | 10,8 / 27,5 | 225 | 111,4 / 129,5 | -109,2 |
| rate sau 1,5× | 20 | 16,3 / 29,6 | 320 | 13,8 / 30,1 | 320 | 101,7 / 119,5 | -100,4 |
| seek liên tục | 10 | 20,3 / 25,7 | 405 | 21,1 / 27,2 | 405 | 114,2 / 125,3 | -111,0 |
| pause khi đang chờ | 5 | 17,6 / 27,8 | 135 | 11,9 / 28,1 | 135 | 99,3 / 118,7 | -100,1 |
| quảng cáo giữa video | 5 | 23,2 / 25,9 | 105 | 23,4 / 26,1 | 105 | 125,1 / 134,2 | -116,3 |
| đổi chất lượng | 15 | 18,7 / 56,6 | 422 | 16,7 / 55,9 | 422 | 114,6 / 150,9 | -114,1 |
| SPA navigation | 10 | 10,9 / 18,0 | 225 | 14,6 / 18,0 | 225 | 107,5 / 121,6 | -105,9 |

Cách đọc:

- projection signed mean chỉ khoảng **-13,1 đến -23,8 ms**;
- direct signed mean khoảng **-100,1 đến -116,3 ms**;
- phần direct chậm hơn projection khoảng **82,7–92,9 ms** trên các series. Phép đo chưa tách được độ trễ khởi phát, độ trễ báo vị trí và độ trễ đầu ra;
- 75/75 boundary record đều có `reason="outside-cue"`; không có clip nào kết thúc tự nhiên bằng event `ended` trong measurement. Boundary p95 nhỏ vì Scheduler cắt voice khi video rời cue, không phải vì voice thật kết thúc khớp boundary.

Ngay trước khi Scheduler gỡ `src`, cả 75 lần đều còn thời lượng trên đồng hồ của voice element. Tính `1000 * (clip.durationS - elementVoiceTimeS)` theo `videoId` và `clipId` cho từng record: p50 **114,1 ms**, p95 **161,6 ms**, khoảng **82,6–176,7 ms** trên timeline của file, chưa chia cho tốc độ phát. Đây là rủi ro cắt đuôi câu, không phải số ms đã chứng minh bị mất ở loa. Trước khi dùng cách dừng này trong Scheduler, cần kiểm tra tín hiệu cuối clip ở đầu ra thay vì chỉ dựa vào thời điểm video rời cue.

## Kết quả hình–nền

| series | background n | abs p50/p95 ms | signed mean ms |
|---|---:|---:|---:|
| rate trước 1,5× | 285 | 105,5 / 132,9 | +106,1 |
| rate sau 1,5× | 450 | 119,7 / 134,3 | +119,9 |
| seek liên tục | 485 | 97,6 / 109,0 | +92,0 |
| pause khi đang chờ | 165 | 103,1 / 109,4 | +99,0 |
| quảng cáo giữa video | 120 | 92,8 / 105,8 | +90,0 |
| đổi chất lượng | 565 | 123,4 / 162,3 | +122,1 |
| SPA navigation | 285 | 96,1 / 121,5 | +101,9 |

Signed mean dương gần bằng abs mean: video hầu như luôn chạy trước nền. Đây là offset hệ thống của cơ chế background bằng `HTMLAudioElement` độc lập, không phải noise quanh zero. Fixture ngắn nên không kết luận drift dài hạn.

## Spread giữa các iteration

Khoảng p95 của từng iteration:

| series | boundary p95 range ms | projection p95 range ms | direct p95 range ms | background p95 range ms |
|---|---:|---:|---:|---:|
| rate trước 1,5× | 22,5–27,3 | 22,8–27,7 | 116,1–134,2 | 112,5–133,6 |
| rate sau 1,5× | 28,5–30,1 | 28,6–30,2 | 114,4–125,2 | 117,7–136,1 |
| seek | 20,8–25,7 | 24,8–27,6 | 124,6–127,5 | 103,5–112,2 |
| pause-waiting | 13,3–27,8 | 9,6–28,2 | 97,9–118,8 | 103,5–110,1 |
| ad | 22,4–25,9 | 22,7–26,2 | 106,3–134,9 | 91,1–107,1 |
| quality | 42,1–56,6 | 42,4–56,8 | 135,2–174,6 | 152,3–167,0 |
| SPA | 14,6–18,0 | 14,7–18,1 | 110,4–122,3 | 117,8–122,2 |

Nhận xét spread:

- direct và background có spread lớn hơn projection vì chịu startup/seek latency của element thật;
- `pause-waiting` chỉ có một boundary event mỗi iteration, nên boundary p95 của series này yếu về thống kê;
- `quality` rất ổn định ở projection quanh 42–57 ms vì discontinuity +40 ms là cố định, trong khi direct/background dao động thêm do reload element thật.

## Gate và evidence validation

Runner bây giờ fail khác 0 sau khi ghi evidence nếu có bất kỳ lỗi nào thuộc các nhóm:

- thiếu scenario/iteration, `scenarioError`, browser console/page error, server error;
- thiếu series voice projection/direct/background hoặc merged measurement không đủ count tối thiểu;
- không đủ bằng chứng playback thật: thiếu `voiceStarted`/`clipsStarted`, `voice.currentTime` không tiến, `video.currentTime` hoặc `background.currentTime` không tiến, server không nhận request/byte;
- `fetchErrors`, `playErrors` hoặc `playInterruptions` khác 0;
- `staleClipPlays` khác 0, auto-resume sau user pause khác 0, không restore rate/volume;
- thiếu expectation riêng: rate phải đổi 1,5×; seek phải vào waiting; pause-waiting phải có clip ready trong observation window của user pause; ad phải pause voice/background và resume sau ad; quality phải reload và reapply rate; SPA phải có stale response thật nhưng không stale voice start.

`pause-waiting` ghi `userPauseObservationWindow` cho từng iteration. Ví dụ iteration 1: watcher bắt đầu ở 394,6 ms, user pause ở 394,7 ms, clip ready ở 956 ms, user play ở 1308,2 ms, watcher dừng ở 1309,3 ms; `unexpectedPlayEventsDuringUserPause=[]`. Cả 5 iteration đều tương tự và không có play event nào của video/voice/background trong khoảng user pause.

Test gate:

```bash
cd spikes/playback-sync
npm test
```

Test tạo dữ liệu lỗi giả cho scenario error, fetch error, stale clip, unexpected play trong user pause, thiếu expectation ad/SPA, thiếu direct series, thiếu scenario và không phát thật. Test cũng chạy `node run.mjs --validate-only <file>` trên file lỗi giả và assert exit code 1 sau khi file đã được ghi `validation`, đồng thời assert file hợp lệ exit 0.

Lượt benchmark cuối đã được revalidate bằng validator mới nhất:

```text
validate_exit=0
[spike] wrote validation evidence .../results/playback-sync-results.json
[spike] validation ok
```

## Invariant và lỗi trong lượt cuối

| scenario | staleClipPlays | staleResponses | autoResumeViolations | rate restore | volume restore | scenario errors | play/fetch errors | play interruptions |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| rate | 0 | 0 | 0 | 5/5 | 5/5 | 0 | 0 | 0 |
| seek | 0 | 0 | 0 | 5/5 | 5/5 | 0 | 0 | 0 |
| pause-waiting | 0 | 0 | 0 | 5/5 | 5/5 | 0 | 0 | 0 |
| ad | 0 | 0 | 0 | 5/5 | 5/5 | 0 | 0 | 0 |
| quality | 0 | 0 | 0 | 5/5 | 5/5 | 0 | 0 | 0 |
| SPA | 0 | 10 | 0 | 5/5 | 5/5 | 0 | 0 | 0 |

Các bằng chứng “work really happened”:

- server fixture nhận **130 clip request**, **70 media request**, phục vụ khoảng **76,7 MB**, `serverErrors=0`;
- `voiceStarted` tổng theo scenario: rate 30, seek 25, pause-waiting 5, ad 5, quality 20, SPA 10;
- `voiceDirectSampleCount` bằng `voiceSampleCount` trong mọi scenario, nên direct series không bị thiếu;
- `browserConsoleErrors=[]`;
- `waitingCount`: seek 10 lần (tổng khoảng 5.395 ms), pause-waiting 5 lần (tổng khoảng 4.609 ms), đúng mục tiêu kiểm tra latency;
- SPA có `backgroundCorrections=5` do hard realign sau navigation; các scenario khác không cần correction vì offset nằm dưới ngưỡng 450 ms của prototype.

## Diễn giải chính

### Hình–giọng

- Projection vẫn cho thấy control-plane scheduling khá ổn: p95 18–31 ms ngoại trừ quality mô phỏng reload là 55,9 ms.
- Direct media clock cho thấy voice element chậm hơn video nhiều hơn rõ rệt: p95 118,7–134,2 ms ở các scenario thường, 125,3 ms cho seek, 121,6 ms cho SPA và 150,9 ms cho quality.
- Không nên kết luận “đổi 1,5× làm direct sync tốt hơn” chỉ vì p95 giảm từ 129,5 xuống 119,5 ms; phần giảm có thể do cùng một startup latency được chia theo rate và timeline nhanh hơn. Cần acoustic/WebAudio measurement để kết luận trải nghiệm.
- Quality direct p95 150,9 ms đo trên mô hình reload có discontinuity cố ý +40 ms. Đây không phải giới hạn trên cho adaptive quality switch của YouTube.

### Hình–nền

- Background p95 là 105,8–162,3 ms tùy scenario; signed mean dương 90,0–122,1 ms.
- Cơ chế media element độc lập có offset hệ thống cỡ 100 ms. Nếu yêu cầu sync nền thấp hơn mức này, PR Phát nhạc nền cần alignment chủ động hoặc pipeline WebAudio thay vì hai media element độc lập.
- Fixture quá ngắn để kết luận drift dài hạn; chỉ kết luận offset/startup behavior trong prototype.

## Benchmark checklist

1. **Yếu tố giới hạn**: không phải CPU/server. Máy 4 CPU có load thấp, server local không lỗi, browser console sạch. Giới hạn chính là scheduling và startup/reporting latency của browser media element, timer 20 ms của Scheduler và sampling 75–100 ms. Bằng chứng là direct chậm hơn projection khoảng 83–93 ms một cách hệ thống.
2. **Tinh chỉnh/cấu hình**: đây không phải cấu hình production. Browser headless, muted, autoplay được cho phép; server local; media synthetic; không chạy trong YouTube player thật. Do đó không chọn “winner” implementation, chỉ chốt baseline và state machine.
3. **Giới hạn vật lý**: projection p95 20–30 ms hợp lý với tick 20 ms; direct/background cỡ 100 ms có cơ chế startup element giải thích. Không có con số nhỏ phi lý gần 0.
4. **Lỗi**: fetch/play/scenario/server/browser console errors đều là 0; `playInterruptions=0`; validation cuối `ok=true`.
5. **Tái lập**: 5 iteration/scenario, không loại warm-up. Đã báo range p95 theo iteration. Không luân phiên A/B vì đây không phải so sánh hai implementation.
6. **Mức độ liên quan**: liên quan trực tiếp tới state machine Scheduler và race event browser; direct/background liên quan tới media-element clock nhưng vẫn không đủ để kết luận lip-sync nghe được trên YouTube.
7. **Công việc có thật sự diễn ra**: có request/byte thật, clip thật được start, `voice.currentTime`, `video.currentTime` và `background.currentTime` đều tiến; server stats và validation gate kiểm chứng điều này.

## Chốt state machine

Quyết định từ spike:

1. `pausedBy` là một trạng thái mutually-exclusive: `none | user | waitingForDub | ad`.
2. Chỉ `waitingForDub` được tự resume. Khi `pausedBy=user`, clip ready không được tự chạy lại; phải đợi `userPlay()`. Khi `pausedBy=ad`, chỉ resume khi ad state kết thúc.
3. `epoch` tăng khi start/stop dubbing, user seek và đổi chương trình/clip list. Mọi async response/start phải capture epoch và revalidate trước khi phát.
4. Response trễ không tự động là clip “cũ” về nội dung; điều cấm là phát sai context. `startClip` phải kiểm tra cả epoch và cue hiện tại (`videoId`, `clipId`, time position) trước khi commit playback.
5. Quality reload cùng chương trình **không nên tăng epoch** như một navigation, nhưng phải có gate `mediaReloading` để chặn seek handler/start clip trong reload, rồi apply lại `appliedRate` vì browser reset rate khi đổi `src`.
6. Seek làm dừng voice hiện tại ngay, tăng epoch và để tick sau seek quyết định cue mới. Không resume clip cũ dù response vừa về.
7. Khi tắt dubbing phải khôi phục cả `video.playbackRate` về `userRate` và `video.volume` về `userVolume`; invariant này cần test riêng trong PR Scheduler.
8. Scheduler production không được dùng wall-clock projection làm bằng chứng sync duy nhất; phải có telemetry hoặc test direct media clock/WebAudio cho startup latency.

## Baseline đề xuất cho các PR sau

Dùng hai lớp baseline riêng:

**Control-plane projection/boundary (không phải perceptual sync):**

- voice boundary p95 trước rate: **27,3 ms**; sau 1,5×: **29,6 ms**;
- seek: **25,7 ms**; pause-waiting: **27,8 ms**; ad: **25,9 ms**; quality reload mô phỏng: **56,6 ms**; SPA: **18,0 ms**;
- projection instant p95 trước rate: **27,5 ms**; sau 1,5×: **30,1 ms**.

**Direct media-element clock (gần hơn với sync thật nhưng vẫn không phải acoustic):**

- direct voice p95 trước rate: **129,5 ms**; sau 1,5×: **119,5 ms**;
- seek: **125,3 ms**; pause-waiting: **118,7 ms**; ad: **134,2 ms**; quality reload mô phỏng: **150,9 ms**; SPA: **121,6 ms**;
- background abs p95: **105,8–162,3 ms** tùy scenario.

Không copy nguyên các ngưỡng này thành SLA production. Nếu PR production fail vượt baseline spike quá 10% theo Plan, cần so sánh cùng harness này và phân biệt control-plane regression với media pipeline latency. Với voice/background, direct baseline cho thấy kiến trúc cần compensation hoặc WebAudio trước khi kỳ vọng sync dưới ~100 ms.

## Đối chứng tín hiệu cuối clip bằng WebAudio

Chạy `node test/web-audio-tail.mjs` từ `spikes/playback-sync/`. Chromium 159.0.8154.6 render PCM 48 kHz bằng `OfflineAudioContext`. Mỗi clip có marker 20 ms ở đầu và cuối với cực tính ngược nhau. Ba kênh dùng chung buffer và công thức `syncRates` của prototype. Đây là kiểm tra tín hiệu sau render, không phải đo loa hoặc độ trễ thật của browser.

| Kịch bản | Đúng giờ, dừng ở biên | Trễ 100 ms, dừng ở biên | Trễ 100 ms, phát hết |
|---|---:|---:|---:|
| 6 tỉ lệ fixture × 2 tốc độ | 12/12 còn marker cuối | 0/12 | 12/12 |
| Clip dài 2,5 lần slot × 2 tốc độ | 0/2 | 0/2 | 2/2 |

Cả 42 kênh có marker đầu. Độ trễ 100 ms là đầu vào cố ý, không phải số đo mới. Ở tỉ lệ 2,5, ngay cả khi khởi phát đúng giờ, công thức giới hạn tốc độ khiến clip dài hơn cửa sổ phát 750 ms tại 1× và 500 ms tại 1,5×. Chuyển sang WebAudio không tự giải quyết việc mất âm cuối. Scheduler phải xét thời điểm kết thúc audio thực tế và khoảng trống trước câu tiếp theo. Không áp dụng “phát hết” vô điều kiện khi đã seek, đổi video hoặc clip hết hiệu lực.

## Đối chứng thời gian thực

`node test/live-tail.mjs` chạy lại cùng 14 tổ hợp trên `AudioContext` 48 kHz và đếm mẫu PCM tại đầu vào `AudioWorklet` trong Chromium 159.0.8154.6. Máy Oracle 4 CPU, load average trước khi chạy 0,14 / 0,20 / 0,27. Cả 42 đường có marker đầu. Khi dừng tại biên, 12/14 đường bắt đầu đúng giờ giữ marker cuối, hai đường tỉ lệ 2,5 mất marker. Khi cố ý bắt đầu trễ 100 ms, 0/14 đường dừng tại biên và 14/14 đường phát hết giữ marker cuối. Không có timeout hay assertion lỗi.

Đây là phép đo tín hiệu của `AudioBufferSourceNode` với thời điểm bắt đầu và dừng đã đặt trước. Không suy ra độ trễ tự nhiên của `HTMLAudioElement`, hành vi Scheduler khi đổi tốc độ giữa câu, hoặc âm thanh thực ra loa.

## Hạn chế còn lại

- Không có acoustic loopback; phép kiểm marker offline không kết luận được người nghe thấy lệch bao nhiêu.
- Không chạy trên YouTube thật, player thật, mạng thật hoặc quảng cáo thật.
- Fixture video 5 fps, 17 s; không đo drift dài hạn hoặc tải CPU cao.
- `pause-waiting` và `ad` có ít boundary sample vì mỗi iteration chỉ bao phủ một cue chính.
- Direct metric giả định rate không đổi trong thân clip; harness hiện tại thỏa điều này nhưng production cần công thức tích phân/segmented clock nếu đổi rate giữa clip.
- Latency response là deterministic trong fixture; chưa mô phỏng jitter mạng hoặc backend trả clip partial/streaming.
