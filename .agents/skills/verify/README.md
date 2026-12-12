# DubFlow verify skill

Entrypoint: `scripts/verify` từ gốc repo. Skill dùng Playwright Chromium persistent context nạp extension unpacked từ package build tạm, server FastAPI stub và fixture YouTube tổng hợp; không gọi YouTube thật.

```sh
scripts/verify
scripts/verify --server-url http://127.0.0.1:8765
scripts/verify doctor --server-url http://127.0.0.1:8765
```

Evidence nằm ở `verify-evidence/<run-id>/` và không bị cleanup xóa. Cleanup chỉ kill đúng server PID do verify tạo; server truyền qua `--server-url` không bị kill. Token server nếu đọc được từ thư mục dữ liệu chỉ dùng để che khỏi log và không bao giờ ghi vào evidence. `/v1/health` được kiểm chứng không cần token.

Đọc [`SKILL.md`](SKILL.md) trước khi vận hành. Feature map nằm ở [`features/`](features/README.md).

Nếu Chromium không mở được vì Linux thiếu thư viện như `libatk` hoặc `libXcomposite`, cài system dependency bằng đúng Playwright đã pin:

```sh
cd .agents/skills/verify
npm ci --no-audit --no-fund
sudo env PATH="$PATH" ./node_modules/.bin/playwright install-deps chromium
```

## Kiểm tay bắt buộc ngoài CI

Kết quả xanh của skill này chỉ là Chromium + fixture tổng hợp. Edge và YouTube thật phải kiểm tay bằng profile trình duyệt có giao diện trên máy người dùng. Không dùng fixture để kết luận tương thích Edge, nhãn phụ đề YouTube production, quyền Local Network Access, hay hành vi player thật.
