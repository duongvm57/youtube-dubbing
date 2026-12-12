# Spike model TTS và tách nền

Trạng thái: **chưa đo model thật**. [Runner và adapter](../../spikes/tts-models/README.md) đã có đường chạy cho năm cấu hình VieNeu và ba backend tách nền. Đã kiểm giao thức bằng fixture, dùng Demucs với mạng giả và ONNX Runtime với graph tổng hợp. Chưa chạy MLX trên Mac, chưa tải trọng số, chưa chọn model và chưa có baseline. `fixtures/phrases_30.txt` là placeholder kiểm chứng harness, chưa phải 30 câu thật theo Plan.

## Kiểm chứng harness offline

Các kết quả sau chỉ chứng minh harness chạy được bằng dữ liệu tổng hợp, không phải số đo model và không được dùng làm baseline.

- `python3 -W error::ResourceWarning -m unittest discover -s spikes/tts-models -p 'test_*.py'`: kiểm cả trường hợp TTS chạy riêng hoặc chạy chung gặp lỗi. Khi đó không dùng cặp này để suy ra ngưỡng TTFA.
- Runner từ chối item TTS sai thứ tự `start`/`first_audio`/`done`, timestamp lùi hoặc không hữu hạn, `audioDurationS` không hữu hạn dương, `audioBytes` không phải integer dương, và `cpuS` không hữu hạn không âm. Item lỗi có metric null nên không đóng góp baseline. `validate`/`run` cũng từ chối WAV không phải PCM16 hoặc sai duration/channels/sampleRate theo `audioFixtureSpec` và adapter config.
- `python3 spikes/tts-models/benchmark.py validate --config spikes/tts-models/matrix.synthetic.json --machine synthetic-machine`: pass.
- Smoke run synthetic ngày 2026-12-12 theo đúng hai đợt `browser-load off/on`, 5 repetition mỗi case, analyzer merge tạo 8 nhóm TTS, 5 nhóm separation và 4 comparison; tổng lỗi 0; mọi nhóm đều mang nhãn synthetic. Không báo cáo TTFA/RTF synthetic ở đây vì chúng là hằng số fixture.

## Khẳng định cần kiểm chứng

Trước khi đo, người chạy cần điền câu khẳng định sẽ ship, ví dụ: “Trên `<machine>`, `<model>` đạt TTFA p95 `<s>` và không làm video dừng trên đoạn thoại dày với chính sách `<policy>`”. Không dùng kết quả synthetic để điền câu này.

## Ma trận artifact và license

Ngày 2026-12-12, đã đọc metadata `cardData.license`, `sha` và `siblings[].lfs.sha256` từ Hugging Face, không tải trọng số. Link dưới đây ghim revision của model card. Mỗi dòng chỉ nêu **một file đại diện**, không phải checksum toàn bộ model. Trước khi đo phải so hash của các file thực dùng với metadata của cùng revision, kể cả codec, tokenizer và voice. Không dùng license của SDK để suy ra license của trọng số.

| model | artifact/revision/hash | license | license evidence | ghi chú |
|---|---|---|---|---|
| VieNeu v3 Turbo fp32 | `onnx/vieneu_prefill.onnx` | Apache-2.0 | [Turbo](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo/blob/b5daee790bf7f94da74232259b4d8388dd2b80a7/README.md) | `27f8b064f6b57b5448e95d095f1959588c005d614678045c2b97ecccf3b7a0f7` |
| VieNeu v3 Turbo int8 | `onnx_int8/vieneu_prefill.onnx` | Apache-2.0 | [Turbo](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo/blob/b5daee790bf7f94da74232259b4d8388dd2b80a7/README.md) | `c6a80dabf67c820de798f8deb7d4e0f37d81b5d76e33fbe20ab5a67f2d371f4e` |
| VieNeu v3 Nano | `vector_estimator.onnx` | Apache-2.0 | [Nano](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Nano/blob/58743fbdfbc6675cfdbe7b6f6d75489660cb16d9/README.md) | `c6c1d4398ca35d3ad1bd3f0459413d1b975d09e7f2f3a2b4493a7b92bbf6ce93` |
| VieNeu 0.3B | `model.safetensors` | Apache-2.0 | [0.3B](https://huggingface.co/pnnbao-ump/VieNeu-TTS-0.3B/blob/406edb9e4ef94fd4ef00709df354b8f3173f61e0/README.md) | `cb366c8e3fa8bee3af2333232b57c2a71ba221e01c60bec9c8f959884215927d` |
| VieNeu 0.3B GGUF 4-bit | `VieNeu-TTS-0_3B-Q4_0.gguf` | CC-BY-NC-4.0 | [GGUF riêng](https://huggingface.co/pnnbao-ump/VieNeu-TTS-0.3B-q4-gguf/blob/48821655ae8e7c390bd6f91e0e63127b6f9ecd16/README.md) | `d9c588db01565a9607fef7dcc3cce517f2e6c2d3e74e4ac8357d9e70de8ed897` |
| VieNeu 0.5B | `model.safetensors` | Apache-2.0 | [0.5B](https://huggingface.co/pnnbao-ump/VieNeu-TTS/blob/6a05f88367fb3b59261160f6787f4a45fcff2c24/README.md) | `d142ffccf7983a04616a08456cd9f61632c86e76df1ef029461847b1129e2d45` |
| Demucs CPU | — | — | — | — |
| MDX-Net ONNX | — | — | — | — |
| demucs-mlx | — | — | — | chỉ chạy trên Mac M1 Pro |

## Môi trường đo

| machine | OS thực tế | RAM | CPU governor/power mode | trình duyệt và phiên bản | video 1080p dùng làm tải | tải trước khi đo |
|---|---|---:|---|---|---|---|
| Oracle ARM | — | — | — | — | — | — |
| Mac M1 Pro | — | — | — | — | — | — |
| Windows Ryzen 7 7840HS | — | — | — | — | — | — |

Mỗi run phải kèm `run-manifest.json`. Nếu máy đang bận không dừng được, ghi rõ nhiễu và cách luân phiên case.

## Kết quả TTS chạy riêng

Bảng này lấy từ `summary.json` sau khi chạy model thật. Các ô hiện tại cố ý để trống.

| machine | model | browser load | n | errors | load median s | TTFA p50 s | TTFA p95 s | queueWait p95 s | end-to-end first audio p95 s | RTF p50 | RTF p95 | CPU/wall p50 | RAM đỉnh | nghe thử |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Oracle ARM | `<model>` | false | — | — | — | — | — | — | — | — | — | — | — | — | — |
| Oracle ARM | `<model>` | true | — | — | — | — | — | — | — | — | — | — | — | — | — |
| Mac M1 Pro | `<model>` | false | — | — | — | — | — | — | — | — | — | — | — | — | — |
| Mac M1 Pro | `<model>` | true | — | — | — | — | — | — | — | — | — | — | — | — | — |
| Windows Ryzen 7 7840HS | `<model>` | false | — | — | — | — | — | — | — | — | — | — | — | — | — |
| Windows Ryzen 7 7840HS | `<model>` | true | — | — | — | — | — | — | — | — | — | — | — | — | — |

## Kết quả tách nền chạy riêng

| machine | separator | n | errors | load median s | first segment p50 s | tách hết p50 s | RTF p50 | CPU/wall p50 | RAM đỉnh | ghi chú |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Oracle ARM | Demucs CPU | — | — | — | — | — | — | — | — | — |
| Oracle ARM | MDX-Net ONNX | — | — | — | — | — | — | — | — | — |
| Mac M1 Pro | Demucs CPU | — | — | — | — | — | — | — | — | — |
| Mac M1 Pro | MDX-Net ONNX | — | — | — | — | — | — | — | — | — |
| Mac M1 Pro | demucs-mlx | — | — | — | — | — | — | — | — | — |
| Windows Ryzen 7 7840HS | Demucs CPU | — | — | — | — | — | — | — | — | — |
| Windows Ryzen 7 7840HS | MDX-Net ONNX | — | — | — | — | — | — | — | — | — |

## Chạy cùng nhau và mô phỏng dừng video

Mỗi dòng là một tổ hợp `machine × TTS model × separator × policy` sau khi analyzer chạy. `stall` là mô phỏng lịch phát bằng thời điểm clip `done`, không phải `first_audio`.

| machine | TTS model | separator | policy | TTFA p95 baseline s | TTFA p95 combined s | increase % | stall count max | tổng stall p95 s | errors | kết luận tạm |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---|
| `<machine>` | `<model>` | `<separator>` | tts-absolute | — | — | — | — | — | — | — |
| `<machine>` | `<model>` | `<separator>` | parallel-limited | — | — | — | — | — | — | — |

## `maxTtfaIncrease`

Analyzer vẫn hiển thị các so sánh `synthetic` để kiểm tra harness nhưng loại chúng trước khi chọn ngưỡng. Nếu chỉ có dữ liệu tổng hợp, báo cáo ghi fallback 25% và không gắn bằng chứng đo.

Chưa đặt giá trị. Sau khi chủ dự án chọn policy, chạy analyzer với `--policy <policy>` và điền:

| policy đã chọn | giá trị | basis | evidence |
|---|---:|---|---|
| — | — | — | — |

Nếu không có lượt đo nào thỏa đủ điều kiện evidence — baseline cùng `browserLoad`, increase dương, stall bằng 0, simulation hợp lệ và không lỗi — Plan cho phép dùng 25% như một mức **đề xuất chưa có số đo**. Không được ghi 25% như baseline.

## Kiểm chứng benchmark-checklist

Điền sau khi đo, không điền bằng suy đoán:

1. Yếu tố giới hạn là gì, bằng chứng từ counter/profile nào?
2. Mỗi bên đã chạy đúng cấu hình sản xuất và đã tinh chỉnh chưa?
3. Kết quả có vi phạm giới hạn vật lý nào không?
4. Có bao nhiêu lỗi, output có được kiểm tra là có audio thật không?
5. Mỗi bên có ít nhất 5 repetition luân phiên không, median và range là bao nhiêu?
6. Kết quả vi mô có đáng kể trên đường phát đầu cuối không?
7. Công việc có thật sự xảy ra trong vùng bấm giờ không?

## Kết luận và khuyến nghị

Chưa có. Phần này chỉ được điền sau khi chủ dự án cung cấp artifact/adapter và chạy trên cả ba máy đích. Khuyến nghị cuối cùng phải nêu riêng model cho từng loại máy, chính sách ưu tiên CPU, các đánh đổi license và nhận xét nghe thử.
