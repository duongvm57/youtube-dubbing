# Fixture phụ đề tổng hợp

Bộ fixture ở đây là dữ liệu tổng hợp cho repo public, không phải phụ đề YouTube thật.

- `edge-cases.json3`: cue chồng nhau và một event chỉ có xuống dòng.
- `standard-10min.json3`: track tổng hợp cho video chuẩn mười phút.
- `*.expected.json`: `Cue[]` mong đợi sau khi áp dụng quy tắc `startS` và `endS` trong kế hoạch.
- `empty-track.json3`: response track rỗng 0 byte ở tầng transport. File này không phải JSON nên chưa có expected cue; PR lấy phụ đề sẽ quyết định cách phân biệt track rỗng, không có track và lỗi tải.

Sinh lại tất định bằng:

```sh
python3 extension/test/fixtures/captions/generate.py
```

Các fixture của PR sau đặt tại `server/tests/fixtures/`: file audio cục bộ ba phút do PR tách nền tạo, và ba track fixture do PR trần cache tạo.
