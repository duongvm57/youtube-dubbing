# Archive của kế hoạch

Thư mục này giữ lịch sử, bằng chứng và phản biện của kế hoạch. Không cần đọc để làm PR. Quyết định hiện hành nằm ở [`../plan.md`](../plan.md).

| File | Nội dung |
|---|---|
| [`plan-before-cleanup.md`](plan-before-cleanup.md) | Bản `plan.md` nguyên văn trước lượt dọn docs 2026-12-11: route, bảng bằng chứng E1–E11, phản biện bản ý tưởng, kiến trúc, PR, phần Verification |
| [`plan-history.md`](plan-history.md) | Bảng chỗ sửa D1–D38 và finding của từng vòng interrogate |
| [`plan-review.md`](plan-review.md) | Interrogate vòng 3 của kế hoạch: `pass`, 4 finding không chặn N1–N4 |
| [`idea.md`](idea.md) | Bản ý tưởng gốc của chủ dự án |
| `prototypes/` | Script và output của bằng chứng E8–E11. Chỉ có ở máy local, `.gitignore` loại khỏi repo |

## Mã cũ và tên mới

Các file trong thư mục này dùng mã. `plan.md` hiện hành dùng tên mô tả.

| Mã cũ | Tên mới |
|---|---|
| R0 | Khung dự án ([`../tasks/project-scaffold.md`](../tasks/project-scaffold.md)) |
| S1 | Spike nguồn audio (`spikes/audio-source/`) |
| S2 | Spike phụ đề (`spikes/captions/`) |
| S3 | Spike model TTS và tách nền (`spikes/tts-models/`) |
| S4 | Spike gọi server từ extension (`spikes/server-access/`) |
| S5 | Spike đồng bộ phát (`spikes/playback-sync/`) |
| S6 | Spike dịch theo batch (`spikes/batch-translation/`) |
| S7 | Spike cài và gỡ (`spikes/install/`) |
| F1 | API lõi server |
| F1b | Ghép cặp server |
| F2 | Hàng đợi TTS |
| F3a | Phụ đề qua server |
| F3 | Lấy phụ đề |
| F4 | Provider dịch |
| F5 | Chế độ chỉ phụ đề |
| F6 | Scheduler lồng tiếng |
| F7 | Khớp nhịp |
| F8 | Tách nền |
| F9 | Phát nhạc nền |
| F10 | Trần cache |
| F11 | Shorts |
| F12 | Installer |
| Q1–Q13 | 13 câu ở mục "Câu hỏi cho chủ dự án", cùng thứ tự. Q6 là "Giới hạn khớp nhịp", Q7 là "Phím tắt" |
| `prototypes/p7-remote/` | `prototypes/server-reachability/` (E8, E9) |
| `prototypes/p8-rework/` | `prototypes/cors-url-docker-checks/` (E10) |
| `prototypes/p9-host/` | `prototypes/host-allowlist/` (E11) |
| `prototypes/p1`…`p6` | Không có ở máy này. Chúng thuộc workspace của run kế hoạch cũ |

Các mã khác chỉ có nghĩa trong archive:

- E1–E11: dòng của bảng "Bằng chứng đã chạy" trong `plan-before-cleanup.md`.
- C1–C3, D1, N1–N10, K1–K4, M1–M5, B1: finding của các vòng interrogate và review chéo. `plan-history.md` ghi finding nào sửa chỗ nào.
- D1–D38 trong `plan-history.md`: chỗ sửa của bản bổ sung "server chọn được".
- PSM, BC, FP, RE: các báo cáo reverse của extension mẫu (`youtube-dubbing-playback-state-machine.md`, `-backend-contracts.md`, `-feature-parity.md`, `-reverse-engineering.md`). Chúng không nằm trong repo.
