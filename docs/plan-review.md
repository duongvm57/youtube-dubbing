# interrogate.md: vòng 3 của bản bổ sung "server chọn được" (plan.md sha256 `7fefc607…a948d0`)

## Kết luận

**pass, không có finding chặn.**
- Bản sửa D1 đứng vững: mọi tên mà installer ghi vào `YD_PUBLIC_URLS` đều được server nhận. Tên thiếu trong danh sách thì `/v1/health` trả 403 `host_not_allowed`, service worker đọc được lý do này.
- E11 và depcheck chạy lại cho output khớp từng dòng.
- Có bốn finding không chặn, đều sửa được trong PR liên quan mà không đổi thiết kế hay thứ tự merge: N1 (F12), N2 (F1), N3 (F1b, F3, F5), N4 (F1).

Phiên này chạy nốt bước interrogate của run bị huỷ. File `interrogate.md` cũ trong workspace là kết quả vòng 2 (plan sha `542f68ce…`), đã được thay bằng file này.

## Lệnh bằng chứng của plan đã chạy lại (lead)

Mọi lệnh chạy trên bản sao `/tmp/interrogate-yd6/lead/prototypes`, port 19201–19211.

| Nhận định của plan | Lệnh | Kết quả |
|---|---|---|
| sha256 đầu vào | `sha256sum` hai file trong `run-plan2/` và `.agentflow/inputs/plan/plan.md` | `3a6cd03d…80cdf78`, `cbef683d…f3ec9fa8` khớp requirement. `plan.md` ở workspace root có cùng sha `7fefc607…` với bản input |
| E11 `urls-lan.out` | `python3 -I publicurls.py lan 19202` | `http://10.0.0.20:19202,http://myhost:19202`; đổi port thì giống hệt (`LAN_SAME`) |
| E11 `urls-ts.out` | `python3 -I publicurls.py tailscale 19201` | Lead chạy từ `/tmp` thì lỗi `tailscale.exe: Invalid argument`, script ném `JSONDecodeError`. Sonnet chạy từ `/home/me` thì ra giống hệt `urls-ts.out`. Lỗi do interop WSL phụ thuộc thư mục làm việc, không phải lỗi của plan (xem N1) |
| E11 server A, B, C (`sw.out`) | Ba `YD_BIND=0.0.0.0 python3 -I srv.py 1920{1,2,3}`: A dùng `urls-ts.out` (đổi port), B dùng `urls-lan.out`, C không có danh sách. Sau đó `node sw.mjs ../p7-remote/ext-nohp <9 base>` | Sau khi đổi port, cả 9 dòng giống `sw.out` (`SW_A_SAME`, `SW_BC_SAME`). Dòng log đầu của A là `['100.64.0.10:19201', '127.0.0.1:19201', 'myhost.tailnet-example.ts.net:19201', 'myhost:19201', 'localhost:19201']` |
| Thứ tự merge (dòng 624) | `python3 -I ../p7-remote/depcheck.py plan.md` | `diff` với `p9-host/depcheck.out` rỗng (`DEPS_SAME`) |
| Checkout sạch | `git -C youtube-dubbing status --short`; `git log --oneline` | Không in gì; head chỉ có `5f10065` |

## Finding chặn

Không có.

## Finding không chặn (đứng vững, nên sửa trong PR liên quan)

### N1 (F12, kèm F1). Docker có cổng publish khác cổng trong container thì Host loopback bị 403
Tìm bởi: sonnet và opus, độc lập. Lead tái hiện logic này mà không cần Docker.

Lệnh của sonnet:
```
docker create --name yd6-a -p 127.0.0.1:19350:8765 -e YD_BIND=0.0.0.0 python:3.12-slim python3 -I /srv.py 8765
curl -s -w ' %{http_code}\n' http://127.0.0.1:19350/v1/health
```
Output:
```
{"error": "host_not_allowed", "host": "127.0.0.1:19350"} 403
allowed hosts: ['127.0.0.1:8765', 'localhost:8765']
```
- Opus chạy với `node:22`, `-p 127.0.0.1:19305:8765`, và nhận cùng kết quả cho cả `127.0.0.1` và `localhost`.
- Lead chạy `srv.py 19210` rồi `curl -H 'Host: 127.0.0.1:19350'`: nhận 403 `host_not_allowed`. Không ghi đè Host thì nhận 200.

Vì sao sai:
- Dòng 93 nói `<port>` của hai Host loopback là cổng publish khi chạy Docker.
- Nhưng server trong container chỉ biết cổng nó lắng nghe.
- Ở `--listen local`, `YD_PUBLIC_URLS` rỗng. Vì vậy URL `http://127.0.0.1:<publish>` mà installer in ra sẽ cho 403.
- Unit F12 ở dòng 446 lại có sẵn ca "cổng publish khác cổng trong container".

Vì sao không chặn: mặc định của plan là `-p 127.0.0.1:<port>:<port>` cùng cổng (dòng 439). E10c đã cho thấy cách này chạy được. Phần sửa nằm gọn trong F12.

Đề xuất, chọn một:
- Với Docker, installer luôn ghi `http://127.0.0.1:<publish>` và `http://localhost:<publish>` vào `YD_PUBLIC_URLS`.
- Hoặc Docker chỉ publish cùng cổng.

Sau đó sửa câu ở dòng 93 cho khớp.

### N2 (F1). Câu luật "danh sách gồm `host:port`" không nói Host không có cổng thì hiểu là cổng mặc định
Tìm bởi: opus. Lead tái hiện.

Lệnh:
```
YD_PUBLIC_URLS=https://dub.example.com python3 -I srv.py 19211
curl -H 'Host: dub.example.com' …
curl -H 'Host: dub.example.com:443' …
```
Output:
```
dub.example.com      403 {"error": "host_not_allowed", "host": ":dub.example.com"}
dub.example.com:443  200
```

Vì sao sai:
- Chrome bỏ cổng mặc định khỏi header Host. Opus gọi `https://httpbin.org/headers` từ service worker và nhận lại `"Host": "httpbin.org"`.
- Theo chữ dòng 93, URL `https://…` cho mục `dub.example.com:443`. Prototype E11, vốn được ghi là "theo chữ", từ chối mọi Host không có cổng.
- Unit F1 ở dòng 293 thì mong Host `dub.example.com` → 200. Ca này áp dụng cho `tailscale serve` và reverse proxy.

Vì sao không chặn: chính ca unit đó của F1 sẽ bắt lỗi này.

Đề xuất: thêm vào dòng 93 và F1 câu "Host không có cổng nghĩa là cổng mặc định của scheme".

### N3 (F1b, F3, F5). "Extension luôn gọi health trước" chỉ có ở nút "Kiểm tra"
Tìm bởi: sonnet. Lead đối chiếu với `sw.out` của chính E11.

Lệnh:
```
YD_BIND=0.0.0.0 srv.py 19360
node sw.mjs ext-nohp http://10.0.0.20:19360
```
Output: health trả 403 `host_not_allowed`, còn `voices` báo `Failed to fetch`.

Vì sao sai:
- Dòng 90 hứa extension luôn gọi health trước. F1b chỉ đặc tả bước này cho "Kiểm tra" (dòng 303). Mọi request có token khác đổi `TypeError` thành "Không kết nối được" (dòng 311).
- Người dùng gặp lỗi này khi lưu URL mà không bấm "Kiểm tra", hoặc khi cài lại server với danh sách khác. Server vẫn chạy, nhưng UI báo "Không kết nối được" thay cho "không nhận tên".

Đề xuất: khi một request có token ném `TypeError`, service worker gọi `/v1/health` một lần để phân loại lỗi, kèm một ca unit F1b. Cách khác là sửa câu ở dòng 90.

### N4 (F1). IPv6 trong ngoặc và chữ hoa
Tìm bởi: opus.

**IPv6.** Lệnh:
```
YD_BIND=:: YD_PUBLIC_URLS="http://[fd7a:115c:a1e0::6701:4a57]:19304" srv6.py
```
Server lưu mục `fd7a:…:4a57:19304`, nhưng nhận Host `[fd7a:…]:19304`. Kết quả là 403, dù URL đã có trong danh sách. Lời nhắc "thêm URL vào `YD_PUBLIC_URLS`" vì vậy không bao giờ giải được. Installer không in IPv6, nên chỉ ai tự đặt mới gặp.

**Chữ hoa.** Chrome đổi Host sang chữ thường: gọi `http://MYHOST:19302` thì log ghi `host=myhost:19302`. Plan chỉ nói cắt dấu chấm cuối, không nói so không phân biệt hoa thường. HostName trên tailnet này có chữ hoa (`LAP-330`).

Đề xuất: F1 thêm ca unit cho IPv6 trong ngoặc và cho mục chữ hoa trong `YD_PUBLIC_URLS`.

## Finding không đứng vững hoặc bị loại

- **`tailscale.exe status --json` lỗi `Invalid argument`** (lead, opus, sonnet): chỉ xảy ra khi thư mục làm việc nằm dưới `/tmp`. Chạy từ `/home/me` thì được. Đây là đặc điểm interop của sandbox WSL. F12 đã có đường nhập tay (dòng 432), nên mục này chỉ là ghi chú cho F12: installer nên fallback khi `tailscale.exe` có mặt nhưng lỗi, không chỉ khi không có file.
- **Không ai phá được:**
  - Luật HostName với nhãn đầu ở dòng 434 (opus). Peer `otherhost-laptop` có DNSName `thinkbook-14p`; `getent` phân giải được nhãn đầu, nhưng không phân giải được HostName.
  - Dòng 435: `hostname -f` → `myhost.localdomain` → `127.0.1.1` (opus).
  - Live F1b dòng 319–320 qua được theo chữ (opus).
  - Health 403 là GET đơn giản, đọc được body từ service worker (opus, sonnet).
  - Docker `lan` với cổng publish khác, khi `YD_PUBLIC_URLS` mang cổng publish, cho 200 (sonnet).
  - Các ca unit `lap-330` → 403 và "chỉ có FQDN thì tên ngắn → 403" ở dòng 293 nhất quán với luật (opus).
- **Chưa kiểm:** `tailscale serve`, vì lệnh này đổi cấu hình tailnet; máy thứ hai phân giải tên ngắn; `hostname` trên macOS. Plan đã ghi các mục này ở dòng 459–460, giao cho S4 và F12.

## Model đã tham gia phá

| Adversary | Model | Finding đứng vững | Bị loại |
|---|---|---|---|
| opus | `opus` | N1, N2, N4 | 1 (interop `tailscale.exe`, tự loại) |
| sonnet | `sonnet` | N1, N3 | 0 (interop `tailscale.exe` được ghi là đặc điểm sandbox) |

Chỉ dùng `opus` và `sonnet`, đúng phản hồi của operator. Không adversary nào gọi gate hay sửa workspace. Script và log nằm ở `/tmp/interrogate-yd6/<model>/`. Không còn container `yd6-*` nào chạy.

## Checkout

`git -C youtube-dubbing status --short` không in gì, head vẫn là `5f10065`. Node này không commit và không sửa `plan.md`.
