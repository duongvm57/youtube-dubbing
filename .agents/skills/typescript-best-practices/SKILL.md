---
name: typescript-best-practices
description: Thực hành tốt nhất cho TypeScript. Dùng khi đọc hoặc chỉnh sửa bất kỳ file .ts hoặc .tsx nào.
paths: ["**/*.ts", "**/*.tsx"]
disable-model-invocation: true
---

# TypeScript best practices

Áp dụng skill nguyên tắc **type-system-discipline** trước tiên.

| Quy tắc | Tóm tắt |
|------|---------|
| Discriminated unions | Mô hình hóa các biến thể bằng trường phân biệt literal `kind` để không thể biểu diễn trạng thái bất khả thi. Không dùng túi trường tùy chọn. |
| Branded types | Gắn nhãn kiểu nguyên thủy bằng `& { readonly __brand: "X" }` để không bị trộn lẫn. Xác thực một lần tại ranh giới. Một brand đến từ một type guard xác minh (`input is AgentId`), không bao giờ từ `as`. |
| Constructive modeling | Dựng hình dạng sao cho giá trị bất hợp lệ không thể khởi tạo được. `[T, ...T[]]` cho mảng không rỗng, `[T, T][]` cho độ dài chẵn, `start` cộng `duration` cho một khoảng. Không phải guard lúc chạy, không phải mong ước kiểu tinh chỉnh. |
| Simplest total type | Giữ `T[]` khi mọi thao tác trên nó vẫn toàn phần. Chỉ siết lên `NonEmpty<T>` ở nơi kiểu lỏng buộc dùng `!`, ép kiểu, hoặc ném lỗi "không bao giờ nên xảy ra". |
| `unknown` over `any` | Dữ liệu bên ngoài là `unknown`. |
| Schemas before guards | Trước khi viết tay type guard kiểm tra từng thuộc tính, dùng thư viện schema lúc chạy của repository và suy luận kiểu từ schema, như `z.infer`. |
| No `as` casts | Mọi `as` là một lỗi sập lúc chạy đang chờ nổ. Chỉ ép kiểu sau khi xác thực. |
| Narrowing hierarchy | Discriminant switch > toán tử `in` > `typeof`/`instanceof` > user-defined type guard > `as`. |
| Type guards | Phải xác minh khẳng định của nó. Một guard nói dối tệ hơn `as` vì lỗi ẩn sau một cái tên nói rằng nó an toàn. Đặt tên chúng là `isX` hoặc `hasX`. |
| Exhaustiveness | Đặt nội tuyến `const _exhaustive: never = x;` trong nhánh default để trình biên dịch báo lỗi khi thêm biến thể mới. |
| `satisfies` over `as` | Xác thực giá trị mà không làm rộng kiểu literal. |
| Boundary validation | Phân tích ngay nơi dữ liệu đi vào, thành một kiểu miền có tên. `Record<string, unknown>` (dù viết cách nào) dừng lại tại bước phân tích đó. Tin vào kiểu ở bên trong. Xem skill nguyên tắc **boundary-discipline**. |
| Schema-derived types | Dùng `Pick`/`Omit`/`Parameters`/`ReturnType`/`Awaited`/`typeof` trước khi khai báo một interface mới. |
| Object args | Truyền đối tượng, không truyền theo vị trí, để thứ tự tham số tự giải thích. Bỏ qua trên các đường nóng (kết xuất từng khung hình, bộ tách token, bộ phân tích cú pháp). |
| Real tests | Đừng mock thứ bạn chạy được. Ưu tiên các công cụ test thật của framework kèm kiểm tra rò rỉ/giải phóng tài nguyên, và xác minh UI trên bản build đang chạy. Chỉ mock những gì bạn không chạy cục bộ được. |
| Structured telemetry | Ưu tiên chẩn đoán bằng logger có cấu trúc với đủ ngữ cảnh để gỡ lỗi từ một id. Không dùng `console.log` trong mã ship. |

Ví dụ: `references/patterns.md`.
