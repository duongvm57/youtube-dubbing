# Spike model TTS và tách nền

Thư mục này chứa harness đo và adapter VieNeu v3 ONNX. Không tự tải trọng số hoặc chọn model. Kết quả từ `matrix.synthetic.json` chỉ kiểm tra runner, protocol và phân tích offline.

## Adapter VieNeu v3

Trong bản sao matrix cùng thư mục, đặt `adapterCommand` thành `["python", "vieneu_adapter.py"]` với Python đã cài `vieneu==3.8.7`, và `adapterConfig.modelDir` là đường dẫn tuyệt đối tới snapshot local của từng model. Đặt `ttsVoiceId` là ID preset đã xác nhận trên mọi model thử nghiệm. Không tự đổi giọng khi thiếu preset.

- Turbo fp32 đọc `onnx_update/` theo SDK 3.8.7, **không phải** `onnx/` trong ví dụ metadata. Turbo int8 đọc `onnx_int8/`. Nano đọc trực tiếp thư mục gốc. Kiểm hash đúng graph và các file phụ trước khi chạy; adapter không xác minh checksum thay người đo.
- Adapter bật `HF_HUB_OFFLINE`, kiểm sample rate và số luồng của engine. `first_audio` tính khi nhận chunk PCM float32 không rỗng đầu tiên, không phải thời điểm nghe được. Stream toàn số 0, rỗng hoặc có NaN/Inf báo lỗi. Không lưu audio.
- Từ gốc repo chạy `uv run --no-project --with numpy python -m unittest discover -s spikes/tts-models`. Test dùng engine giả, chưa chứng minh SDK nạp được trọng số trên máy đích.

## VieNeu 0.3B và 0.5B

Dùng cùng `vieneu_adapter.py` với `vieneu-0p3b` hoặc `vieneu-0p5b`. Cần bản PyTorch CPU, Transformers, snapshot local có `model.safetensors`, tokenizer, config và `voices.json`. Đường dẫn không được chứa `gguf` vì SDK 3.8.7 suy backend từ tên đường dẫn. Adapter tắt GGUF mặc định và dùng prompt chat riêng cho 0.5B.

Codec `neuphonic/neucodec-onnx-decoder-int8` phải có sẵn trong cache offline; ghi revision, hash và license của codec riêng trước khi đo. `threads` giới hạn PyTorch, không bảo đảm giới hạn thread pool của codec ONNX. Không suy kết luận giới hạn CPU toàn tiến trình từ thông số này. `first_audio` của backend này là lúc trả đoạn đầu sau khi giải mã, không phải thời gian tới token đầu.

## Adapter Demucs CPU

Đặt `adapterCommand` thành `["python", "demucs_adapter.py"]` với Python có Demucs 4.0.1. `adapterConfig.modelDir` trỏ đến thư mục model local tin cậy đã kiểm hash, `adapterConfig.modelName` là tên model hoặc signature trong thư mục đó. Điền `adapterConfig.sampleRate` và `adapterConfig.channels` đúng thuộc tính `samplerate`/`audio_channels` của artifact đã chọn. Không dùng checkpoint chưa xác minh. Đầu vào là WAV PCM 16-bit có số kênh và sample rate khớp model.

Adapter xử lý từng khối 30 giây, cộng các stem không phải `vocals`, giữ cả khối cuối ngắn hơn và không ghi audio ra đĩa. `first_segment` chỉ phát sau khi tính xong khối đầu. Pause có hiệu lực giữa các khối, không ngắt inference đang chạy. Không dùng thời gian này làm số đo độ trễ truyền mạng hay chất lượng nghe tại chỗ nối. Job không có tín hiệu nền nào bị loại khỏi benchmark.

Từ gốc repo, chạy test tensor với hàm `apply_model` của Demucs và mạng tổng hợp, không tải trọng số:

```sh
uv run --no-project --with numpy --with torch==2.8.0 --with torchaudio==2.8.0 --with demucs==4.0.1 python -m unittest discover -s spikes/tts-models -v
```

## Adapter MDX-Net ONNX

`adapterCommand`: `["python", "mdx_adapter.py"]`. Điền `adapterConfig.modelPath` bằng đường dẫn ONNX local, `sampleRate`, `channels`, `nFft`, `hop`, `bins`, `steps` và `stem` theo đúng artifact. MDX adapter hiện chỉ nhận stereo nên `channels` là 2; vẫn phải khai báo để runner đối chiếu workload trước khi chạy. Không tự suy loại stem từ tên file. `instrumental` dùng trực tiếp tín hiệu dự đoán; `vocals` lấy hỗn hợp trừ giọng. Cùng giao thức WAV và pause/resume như Demucs.

Chỉ nhận graph một input và một output float32 `[1,4,bins,steps]`, thứ tự thực/ảo kênh trái rồi thực/ảo kênh phải. Dùng Hann tuần hoàn, STFT có căn giữa, cắt nửa cửa sổ ở hai biên sau khi khôi phục. Không hỗ trợ graph dự đoán mask, hiệu chỉnh gain riêng hoặc nhiều stem. Cần xác minh cách tiền xử lý của model trước khi đo. `threads` giới hạn luồng intra-op của ONNX Runtime, không phải toàn bộ tiến trình.

Test dùng graph nhân gain stereo tổng hợp qua CPUExecutionProvider, không cần trọng số. Thêm `--with onnx --with onnxruntime` vào lệnh test Demucs để chạy cả hai adapter.

## Demucs MLX trên Apple Silicon

`adapterCommand`: `["python", "mlx_adapter.py"]` với `demucs-mlx==1.6.1` trên macOS arm64. Đặt `adapterConfig.modelDir` trỏ đến cache v1 đã kiểm chứng và `adapterConfig.modelName` là tên model registry. Điền `adapterConfig.sampleRate` và `adapterConfig.channels` đúng artifact như Demucs CPU. Adapter gọi trực tiếp loader safetensors, không gọi đường tự tải hoặc chuyển đổi. Dùng `threads: 1` cho một job và batch size 1; đây **không phải** giới hạn số lõi GPU. Không đặt override `separationThreads` khác 1 cho MLX.

`mx.eval` đồng bộ trước khi báo hoàn thành từng đoạn. CPU và peak RSS chỉ mô tả tiến trình, không đo riêng bộ nhớ hay mức sử dụng GPU. Test Linux chỉ xác minh từ chối sai nền tảng, cộng stem và kiểm shape, chưa chạy MLX. Cần kiểm trên Mac thật trước khi dùng số liệu.

## Mục tiêu đo

Với mỗi máy đích trong Plan là Oracle ARM, Mac M1 Pro và Windows Ryzen 7 7840HS, báo cáo cuối cùng phải có:

- giây nạp model;
- TTFA p50 và p95, trong đó TTFA là giây từ event `start` của adapter tới khi nhận `first_audio`; `queueWaitS` và `endToEndFirstAudioS` được báo riêng;
- RTF p50 và p95, với `RTF = (done - start) / audioDurationS`;
- RAM đỉnh của adapter;
- số lần và tổng giây video phải dừng trong mô phỏng đoạn thoại dày;
- giây tới đoạn nền đầu tiên và giây tách hết file 10 phút;
- TTFA increase khi tách nền chạy cùng TTS, và suy ra `maxTtfaIncrease` theo đúng quy tắc trong Plan;
- artifact revision, hash, license và license evidence của từng model;
- nhận xét nghe thử do người chạy ghi thủ công.

Runner xếp cả 30 request vào hàng đợi adapter ngay tại `t=0` của case. Đây là stress test năng lực sinh clip của backend, không phải mô phỏng scheduler just-in-time của sản phẩm; nhờ vậy `queueWaitS` tách thời gian xếp hàng khỏi TTFA xử lý. Mô phỏng dừng video dùng thời điểm `done`, không dùng `first_audio`, vì API clip trong Plan chỉ chuyển `ready` khi clip hoàn chỉnh. Percentile dùng linear interpolation type 7.

## Chuẩn bị ma trận đo thật

Không sửa trực tiếp `matrix.template.json` thành kết quả đã đo. Sao chép nó cho từng máy, ví dụ `matrix.oracle-arm.local.json`, rồi điền:

1. `os` và `ramBytes` thực tế của máy.
2. `artifact`, revision, hash, `license` và `licenseEvidence` của đúng artifact. Đối chiếu [metadata VieNeu theo revision](../../docs/spikes/tts-models.md#ma-trận-artifact-và-license). Bản 0.3B GGUF 4-bit ở repository riêng có license khác bản `model.safetensors`. Không áp license VieNeu cho model tách nền.
3. `adapterCommand` trỏ tới adapter do người chạy cài. Harness không tự tải model, không suy đoán backend và không chọn artifact.
4. `threads` hoặc `threadsByMachine` theo cấu hình đã tinh chỉnh. Nếu một bên chưa tinh chỉnh được, kết luận so sánh phải ghi “chưa kết luận được” theo benchmark-checklist.
5. `ttsVoiceId` thành một giọng mẫu cố định dùng chung cho mọi model TTS. Không đổi giọng giữa các bên vì như vậy phép so sánh đo cả khác giọng, không chỉ khác model.
6. Đặt 30 câu thật và lịch thoại trong `local/` (Git bỏ qua), trỏ `phrasesPath` và `speechSchedulePath` trong matrix local tới hai file này. Dùng cùng dữ liệu cho cả ba máy. Giữ nguyên fixture tổng hợp để chạy test offline.
7. Điền `inputs.audioFixtureSpec` gồm `durationS: 600`, `channels` và `sampleRate` khớp mọi separator trong matrix. Runner không resample, nên không xếp các separator cần rate hoặc số kênh khác nhau vào cùng một ma trận. Nếu chưa có file thật, tạo workload tổng hợp trong đường dẫn đã bỏ qua Git, ví dụ khi cấu hình đã chọn stereo 44,1 kHz: `python3 spikes/tts-models/fixtures/make_synthetic_audio.py spikes/tts-models/fixtures/source-10min.wav --duration-s 600 --sample-rate 44100 --channels 2`. Nếu `adapterConfig.sampleRate` của MDX hoặc separator khác là 48.000 thì phải tạo và khai báo 48.000, không giả định 44.100. File tổng hợp chỉ để so sánh lặp lại giữa các máy, không phải mẫu nội dung đại diện và không được dùng làm baseline thật. Nếu chủ dự án cung cấp file 10 phút thật, trỏ `audioFixturePath` tới file đó, cập nhật `audioFixtureSpec` theo đúng file và ghi nguồn trong báo cáo. `synthetic-source.wav` chỉ là fixture mono 16 kHz 0,5 giây để test harness.

Kiểm tra matrix trước khi chạy. Cả `validate` và `run` đọc WAV ở `audioFixturePath` rồi từ chối file không phải PCM16, sai duration, sai channels/sampleRate theo `audioFixtureSpec`, hoặc spec không khớp `sampleRate`/`channels` đã khai báo của một separator áp dụng cho máy đó:

```sh
python3 spikes/tts-models/benchmark.py validate \
  --config spikes/tts-models/matrix.oracle-arm.local.json \
  --machine oracle-arm
```

## Điều kiện chạy

Áp dụng benchmark-checklist trước mỗi đợt đo:

- Viết trước khẳng định cần kiểm chứng trong báo cáo.
- Ghi `uptime`, số nhân và các tiến trình đang tải. `run-manifest.json` cũng lưu load average và `os.cpu_count()` khi runner bắt đầu.
- Chạy đủ `repetitions: 5`. Runner luân phiên thứ tự case giữa các repetition để cache và trôi nhiệt không thiên vị một case. `--repetitions` chỉ dùng cho smoke test, không dùng cho baseline.
- Mỗi model phải chạy đúng cấu hình sản xuất dự kiến: native trên máy đích, đúng backend, đúng số luồng, cache artifact đã có sẵn. Tắt hoặc xoá cache audio/output theo nội dung trước mỗi repetition vì spike đo tốc độ sinh/tách thật, không đo cache hit; cache artifact model thì giữ lại như production.
- Đếm lỗi. Một adapter nhanh vì trả lỗi không phải là adapter nhanh.
- Với các case có `browserLoad: true`, mở Chrome hoặc Edge phát cùng một video 1080p đã chọn trước khi runner bắt đầu và ghi video/phiên bản trình duyệt vào báo cáo. Runner không tự điều khiển trình duyệt; đây là phần việc của người chạy trên máy đích.
- Không suy hiệu năng từ máy này sang máy khác. Oracle ARM và Windows Ryzen đo CPU native; Mac M1 Pro đo bản cài native.

Chạy benchmark thành hai đợt để không lẫn điều kiện tải. Đợt `off` chạy khi không có trình duyệt phát video. Đợt `on` chạy sau khi Chrome hoặc Edge đang phát video 1080p đã chọn:

```sh
python3 spikes/tts-models/benchmark.py run \
  --config spikes/tts-models/matrix.oracle-arm.local.json \
  --machine oracle-arm \
  --browser-load off \
  --output spikes/tts-models/results/oracle-arm/off
```

```sh
python3 spikes/tts-models/benchmark.py run \
  --config spikes/tts-models/matrix.oracle-arm.local.json \
  --machine oracle-arm \
  --browser-load on \
  --output spikes/tts-models/results/oracle-arm/on
```

Phân tích gộp:

```sh
python3 spikes/tts-models/benchmark.py analyze \
  --input spikes/tts-models/results/oracle-arm/off spikes/tts-models/results/oracle-arm/on \
  --output spikes/tts-models/results/oracle-arm/analysis
```

Mỗi thư mục run tự mang `run-manifest.json`, bản copy `input-schedule.json` và `input-phrases.txt`, cùng `input-audio.sha256` đúng tại thời điểm đo. `analyze` ưu tiên schedule đã copy này khi merge nhiều run và từ chối merge nếu manifest model/thread/policy, schedule, phrases hoặc audio hash thiếu/khác nhau; chỉ truyền `--schedule` thủ công cho dữ liệu cũ hoặc khi cố tình phân tích lại bằng một lịch đã chọn. Một lần `analyze` chỉ merge các run của cùng một máy; analyzer từ chối measurements nhiều máy để tránh suy hiệu năng chéo máy.

`--browser-load both` chỉ dùng cho smoke test synthetic hoặc rehearsal, vì một tiến trình runner không thể chứng minh trình duyệt vừa đóng vừa phát video trong cùng một đợt.

Nếu chủ dự án đã chọn chính sách CPU, thêm `--policy tts-absolute` hoặc `--policy parallel-limited` để `summary.json` điền `maxTtfaIncrease.selected`. Chưa có số đo increase dương nào đi kèm zero-stall thì analyzer chỉ ghi fallback 25% với nhãn `fallback-no-positive-zero-stall-measurement`; đây là mức Plan đề xuất, không phải baseline đo được. Analyzer cố tình không clamp increase âm/về 0 thành evidence vì một chênh lệch nhỏ quanh zero có thể chỉ là noise và không chứng minh được một ngưỡng dương an toàn. Analyzer chỉ derive `maxTtfaIncrease` khi baseline TTS và combined có cùng `browserLoad`; comparison thiếu baseline cùng điều kiện vẫn được in để chẩn đoán nhưng không làm evidence. Analyzer không tự đặt noise floor; người chạy phải đối chiếu range giữa các repetition theo benchmark-checklist trước khi tin một increase nhỏ.

## Schema measurement

`measurements.jsonl` có schemaVersion 1 và ba loại record:

- `tts_item`: một câu TTS. Ngoài common fields, các trường chính là `phraseIndex`, `chars`, `dueS`, `requestOffsetS`, `queueWaitS`, `ttfaS`, `endToEndFirstAudioS`, `processingS`, `totalS`, `readyOffsetS`, `audioDurationS`, `audioBytes`, `cpuS`, `rtf`, `error`, `synthetic`.
- `separation_job`: một lượt tách file. Các trường chính là `requestOffsetS`, `timeToFirstSegmentS`, `firstSegmentOffsetS`, `totalS`, `outputDurationS`, `rtf`, `segmentCount`, `cpuS`, `error`, `synthetic`.
- `case`: một dòng tổng kết cho mỗi case/repetition, gồm `ttsLoadS`, `separationLoadS`, `ttsAdapterLoadS`, `separationAdapterLoadS`, peak RSS, `errors`, `errorCount`, `caseDurationS`, `synthetic`.

Common fields là `machineId`, `caseType`, `policyId`, `ttsModelId`, `separatorId`, `browserLoad`, `repetition`. `null` nghĩa là không đo được hoặc không áp dụng; `error` là lỗi của item, còn lỗi cấp case nằm trong record `case`. `summary.json` giữ percentile p50/p95/range và số lỗi; `summary.md` chỉ là bản đọc nhanh của JSON đó.

## Adapter protocol

Một adapter là một tiến trình tồn tại trong suốt một case, đọc JSON lines trên `stdin` và ghi JSON lines trên `stdout`. Mỗi dòng là một object hoàn chỉnh. Log chẩn đoán phải đi qua `stderr`, không được lẫn vào `stdout`.

Runner gửi cấu hình đầu tiên:

```json
{"type":"configure","kind":"tts","modelId":"...","artifact":"...","threads":4,"voiceId":"..."}
```

hoặc:

```json
{"type":"configure","kind":"separation","modelId":"...","artifact":"...","threads":2}
```

Adapter nạp model rồi trả:

```json
{"type":"ready","kind":"tts","loadS":12.3,"peakRssBytes":123456}
```

Runner tự đo wall-clock load time từ lúc spawn tiến trình adapter tới khi nhận `ready`, nên `loadS` do adapter trả chỉ là đối chứng cho phần load nội bộ sau `configure`.

Với TTS, runner gửi nhiều request theo hàng đợi:

```json
{"type":"tts","requestId":"tts-1-0","text":"..."}
```

Adapter xử lý một stream theo thứ tự nhận và phát ba event cho mỗi request. `start` được phát khi request rời hàng đợi và bắt đầu chiếm worker:

```json
{"type":"start","requestId":"tts-1-0"}
{"type":"first_audio","requestId":"tts-1-0"}
{"type":"done","requestId":"tts-1-0","audioDurationS":2.4,"audioBytes":115200,"cpuS":1.9,"peakRssBytes":123456}
```

Nếu backend không streaming, adapter phát `first_audio` ngay trước `done`. TTFA khi đó là upper bound bảo thủ và phải ghi chú trong báo cáo. Adapter không được bỏ qua text, không được trả audio rỗng và phải trả `{"type":"error","requestId":"...","error":"..."}` khi thất bại. Runner chỉ chấp nhận đúng thứ tự `start` → `first_audio` → `done` cho từng request, với timestamp không lùi. `audioDurationS` phải là số hữu hạn dương, `audioBytes` phải là integer dương không phải boolean, và `cpuS` nếu có phải là số hữu hạn không âm. Item vi phạm bị đánh lỗi, các trường đo TTFA/RTF và audio bị null, và không thể đóng góp baseline.

Với tách nền, runner gửi:

```json
{"type":"separate","requestId":"sep-1","inputPath":"/path/source.wav","segmentS":30}
```

Adapter phát:

```json
{"type":"first_segment","requestId":"sep-1","segmentIndex":0}
{"type":"done","requestId":"sep-1","outputDurationS":600,"segmentCount":20,"cpuS":420,"peakRssBytes":123456}
```

Policy `parallel_limited` có thể đặt `ttsThreads`, `separationThreads` hoặc biến thể `...ByMachine`. Khi có mặt, các giá trị này ghi đè `threads` của từng adapter trong case combined, để so đúng chính sách “song song có giới hạn luồng”. Policy `tts_absolute` giữ cấu hình adapter và điều phối bằng pause/resume.

Với chính sách `tts_absolute`, runner có thể gửi:

```json
{"type":"control","command":"pause"}
{"type":"control","command":"resume"}
```

Adapter tách nền nên tạm dừng phần compute ở ranh giới segment hoặc điểm kiểm soát an toàn nhưng vẫn nhận/buffer request đã gửi, rồi tiếp tục khi nhận `resume`. Nếu một backend không hỗ trợ pause, adapter phải ghi lỗi rõ trong `stderr` và kết quả của policy đó không được dùng để kết luận.

`cpuS` là CPU time do tiến trình adapter tiêu thụ trong vùng xử lý request, giúp đối chiếu yếu tố giới hạn theo benchmark-checklist. `adapterlib.py` có helper `cpu_time_s()` dùng `os.times()`. `peakRssBytes` nên là peak RSS của tiến trình adapter. `adapterlib.py` có helper cho Linux, macOS và Windows. Nếu model chạy ở tiến trình con khác, adapter phải cộng/đo đúng process tree và mô tả cách đo trong báo cáo.

## Test offline bằng dữ liệu tổng hợp

Không cần model, không cần mạng:

```sh
python3 -m unittest discover -s spikes/tts-models -p 'test_*.py'
python3 spikes/tts-models/benchmark.py validate --config spikes/tts-models/matrix.synthetic.json --machine synthetic-machine
python3 spikes/tts-models/benchmark.py run \
  --config spikes/tts-models/matrix.synthetic.json \
  --machine synthetic-machine \
  --output spikes/tts-models/results/synthetic \
  --repetitions 1
python3 spikes/tts-models/benchmark.py analyze --input spikes/tts-models/results/synthetic
```

Kết quả trong `results/synthetic` luôn là dữ liệu tổng hợp. Không chép các con số đó vào bảng baseline của model thật.
