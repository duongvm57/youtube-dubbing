# Trạng thái dự án (cập nhật 2026-12-12)

## Đang làm

Sáu spike có commit trên các nhánh riêng, chưa tích hợp vào `local-dev`. [Spike phụ đề](plan.md#spike-phụ-đề) vẫn `INCONCLUSIVE`: chưa có ma trận Chrome/Edge thật. Không dùng kết quả fixture để mở các PR tính năng.

Xem thay đổi thực tế từ workspace chính, không cần đổi nhánh:

```sh
git worktree list
git log --branches='spike/*' --not local-dev --date=short --format='%h %ad %s' -15
git diff --stat local-dev...spike/tts-models
```

| Nhánh | Đã kiểm | Việc còn lại |
|---|---|---|
| `spike/captions` | Probe Chromium, runner yt-dlp offline, import đồng thời và playhead cùng máy | Review lại importer và probe trước khi giao đo tay, nhất là khi cue dày hoặc player đổi video |
| `spike/audio-source` | Oracle gặp bot-check ở metadata video đầu; test offline | Review lại nhận diện track và offset. Không tự thử lại khi bị chặn |
| `spike/batch-translation` | HTTP mock và backoff | Review lại gate, chuẩn bị đo provider thật; chưa có baseline |
| `spike/playback-sync` | `db759a7`: AudioWorklet thời gian thực xác nhận mất marker cuối khi chủ động trễ 100 ms và dừng ở biên | Review đường phát của Scheduler; chưa chốt chính sách khi câu tràn slot |
| `spike/server-access` | Chromium loopback, job 62 giây qua restart 3/3 | Review; chưa xác nhận LNA, optional permission, phím thật hoặc bốn đích khác |
| `spike/tts-models` | VieNeu v3 `2f3daae`, 0.3B/0.5B `e47a60f`, Demucs CPU `8a9adad`, MDX-Net `7bed4e6`. Chưa chạy trọng số thật | Xác minh MLX trên Mac, phụ thuộc và license tách nền, review trước khi đo model thật |

## Đã xong

- [PR #4](https://github.com/duongvm57/youtube-dubbing/pull/4) đã merge vào `local-dev` tại `1bf8864`. Popup đọc health từ server stub. Nút player chưa bật lồng tiếng, `json3ToCues` mới có chữ ký.
- Pilot AEL kết thúc ngày 2026-12-12. [AEL Spec](../.ael/system.k) bao phủ extension, server và [Verify](../.agents/skills/verify/README.md). Mọi thay đổi `.ael/` tiếp theo theo quy trình architect chuẩn.
- [Plan](plan.md) đã được duyệt. [Product Decisions](decisions.md) ghi các lựa chọn đã chốt.
- [UI Design](design/README.md) đã merge vào `main` qua PR #2.
- `scripts/verify` đạt 9/9 trên Chromium từ checkout sạch. [CI](https://github.com/duongvm57/youtube-dubbing/actions/runs/48918465618) đã chạy cả ba job. Fixture tổng hợp không thay thế kiểm tra trên Edge và YouTube thật.

## Việc tiếp theo

Lead tiếp tục các việc offline trong bảng trước khi yêu cầu chủ dự án đo. Phiên cần người đầu tiên là kiểm tra phụ đề trên Chrome và Edge thật, cả đăng nhập và không đăng nhập. Đo nguồn audio từ mạng nhà và thử model trên máy đích là các phiên riêng. Spike cài và gỡ chờ kết quả chọn model.

## Quyết định và việc chờ

Đã xử lý 13 câu hỏi ngày 2026-12-12 trong [Product Decisions](decisions.md) và [Plan](plan.md). Phím tắt và giới hạn khớp nhịp không còn chặn implementation. Các PR ghi “chờ duyệt” vẫn cần duyệt trước khi merge. Hosted server chưa có URL, bản dev tiếp tục dùng local.

Review cuối của kế hoạch để lại bốn điểm không chặn. Mỗi điểm ghi ở đoạn "Chưa chốt" trong mục của PR liên quan trong `plan.md`: API lõi server, Ghép cặp server và Installer.
