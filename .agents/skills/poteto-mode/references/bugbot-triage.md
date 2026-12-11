# Phân loại Bugbot (Bugbot triage)

Dùng tài liệu tham khảo này khi playbook Babysit (`../playbooks/babysit.md`) xử lý các bình luận của Bugbot hoặc công cụ tự động hóa review. Mục tiêu không phải là mặc định bỏ qua Bugbot. Mục tiêu là dừng coi mọi bình luận đều là một thay đổi mã bắt buộc.

## Tiêu chí ra quyết định

Phân loại từng luồng Bugbot trước khi hành động:

- `fix`: Bình luận chỉ ra một vấn đề hợp lý về tính đúng đắn, bảo mật, quyền riêng tư, mất dữ liệu, xác thực, thanh toán, di trú, tính lũy đẳng, tranh chấp đồng thời, hoặc hành vi đã ship. Sửa nó ở PR sở hữu thấp nhất, rồi trả lời kèm commit SHA và đóng luồng.
- `dismiss`: Bình luận khớp với một mẫu nhiễu rủi ro thấp đã được ghi chép, và mã nguồn/ngữ cảnh hiện tại chứng minh mối lo ngại đó không cần đổi mã. Trả lời kèm lý do ngắn và đóng luồng.
- `ask`: Bình luận mới lạ, mức độ nghiêm trọng cao, liên quan bảo mật/riêng tư/dữ liệu, hoặc mơ hồ. Hỏi người dùng thay vì đoán.

Khi còn nghi ngờ, hãy hỏi. Bỏ sót một bình luận chất lượng mã gây nhiễu thì rẻ; bỏ sót một lỗi dữ liệu hoặc bảo mật thật thì không.

## Định dạng mẫu đã học

Thêm các mẫu tương lai theo cấu trúc này:

```markdown
### <short pattern name>

- Confidence: candidate | recurring | strong
- Skip when: <conditions that must be true>
- Do not skip when: <risk boundaries>
- Example signal: <phrases or code context that identify the pattern>
- Source: <PR/comment URL or short historical note>
```

Dùng `candidate` cho một hoặc hai ví dụ. Dùng `recurring` sau nhiều lần bác bỏ thực tế. Chỉ dùng `strong` khi mẫu đó hẹp, được xác minh lặp lại và rủi ro thấp.

## Các ứng viên bỏ qua lặp lại

### Thay đổi trực quan có chủ đích trên UI hoặc design system

- Độ tin cậy: candidate
- Bỏ qua khi: Mô tả PR, ảnh chụp màn hình, review thiết kế hoặc mã gần đó nêu rõ thay đổi trực quan, và bình luận Bugbot chỉ đang nhắc lại rằng một mặc định hiển thị dùng chung đã đổi.
- Không bỏ qua khi: Bình luận chỉ tới khả năng tiếp cận (accessibility), độ hiển thị focus, điều hướng bàn phím, độ tương phản màu, hoặc hợp đồng API của component mà PR không cố ý đổi.
- Tín hiệu ví dụ: Bình luận về viền focus, kích thước nút, khoảng cách, hoặc mặc định trực quan của component dùng chung nơi owner trả lời "intentional" hoặc "intended".

### Nơi sử dụng ở tầng trên hoặc cục bộ trong stack mà Bugbot không thấy

- Độ tin cậy: candidate
- Bỏ qua khi: Bugbot gắn cờ một export, component, helper hoặc file là chưa dùng, và danh sách PR kèm diff của forge đang hoạt động, các diff tầng trên của stack, hoặc ngữ cảnh PR cho thấy nó được dùng bởi một PR sau trong stack.
- Không bỏ qua khi: PR hiện tại không thuộc một stack, symbol đó là API công khai, hoặc việc dùng ở tầng trên không thể xác minh được.
- Tín hiệu ví dụ: "Exported component is never used" kèm câu trả lời từ người như "used upstack".

### Trùng lặp tạm thời trong quá trình cài đặt song song

- Độ tin cậy: candidate
- Bỏ qua khi: PR cố ý nhân đôi một lượng nhỏ mã để giữ đường chạy mới song song với đường chạy cũ đang chuẩn bị bị xóa, thay thế, hoặc chứng minh.
- Không bỏ qua khi: Đoạn mã trùng lặp làm thay đổi bảo mật, thanh toán, truy cập dữ liệu, hành vi API, hoặc một lớp trừu tượng dùng chung dài hạn rõ ràng giúp giảm rủi ro.
- Tín hiệu ví dụ: "Significant duplication" hoặc "duplicated validation logic" nơi owner giải thích đường chạy cũ sẽ bị xóa hoặc logic trùng lặp cố ý đặt cục bộ.

### Bất biến sẵn có của framework hoặc component bao phủ cảnh báo

- Độ tin cậy: candidate
- Bỏ qua khi: Mối lo ngại đã được bảo đảm bởi một component dùng chung, hợp đồng framework, bất biến kiểu, hoặc nguồn sự thật duy nhất thấy rõ trong diff hiện tại hoặc mã lân cận.
- Không bỏ qua khi: Bất biến chỉ được giả định chứ không được cưỡng chế, phụ thuộc thời điểm, hoặc vượt qua ranh giới bất đồng bộ/trạng thái nơi các giá trị có thể lệch nhau.
- Tín hiệu ví dụ: Bình luận về thiếu max-height trên một popover bên trong khi popover dùng chung đã cưỡng chế biên khung nhìn, hoặc các giá trị nullable nơi giá trị đã kiểm cục bộ và giá trị truyền vào dùng chung một nguồn.

### Việc nối tiếp hoặc dọn dẹp hoãn lại do owner tuyên bố

- Độ tin cậy: candidate
- Bỏ qua khi: Owner của PR nêu rõ vấn đề là một việc nối tiếp đã biết, hành vi không bị tệ đi bởi PR hiện tại, và bình luận không thuộc khu vực rủi ro cao.
- Không bỏ qua khi: Agent đang hành động mà không có ý kiến của owner, vấn đề thuộc hành vi sản phẩm mức trung bình/cao, hoặc việc trì hoãn sẽ merge một hồi quy mới.
- Tín hiệu ví dụ: "I'll worry about that later" hoặc "we'll delete this eventually".

### Bình luận quy tắc tự rút lại hoặc tự xác nhận báo giả

- Độ tin cậy: recurring
- Bỏ qua khi: Nội dung bình luận hoặc một trả lời sau của Bugbot nêu rõ phát hiện đã được rút lại, đã tuân thủ, hoặc là báo giả, và agent có thể xác minh quy tắc liên quan tại chỗ.
- Không bỏ qua khi: Bằng chứng duy nhất là một người nói "false positive" cho một vấn đề rủi ro cao mà không giải thích.
- Tín hiệu ví dụ: Một bình luận về quy tắc đặt tên file mà chính nội dung của nó nói file đã tuân thủ rồi.

## Hỏi theo mặc định

Không tự động bỏ qua các nhóm sau, ngay cả khi một PR trước đó đã bác bỏ điều tương tự:

- Các phát hiện về bảo mật, quyền riêng tư, xác thực, thanh toán, lưu giữ dữ liệu, dữ liệu huấn luyện, và ranh giới quyền hạn.
- Các phát hiện mức độ nghiêm trọng cao.
- Các phát hiện về di trú, lược đồ (schema), tính lũy đẳng, đồng thời, và hành vi xuyên hệ thống.
- Các bình luận mà bản sửa gợi ý nhỏ và rõ ràng giảm rủi ro mà không đổi ý định sản phẩm.

Dữ liệu lịch sử cho thấy con người đôi khi bác bỏ các bình luận về bảo mật/luồng dữ liệu. Hãy coi đó là quyết định phán đoán của owner, không phải quy tắc bỏ qua cho cả nhóm.

## Các bài học ứng viên từ các đợt babysit gần đây

Nối thêm các bài học ứng viên mới vào đây trong hoặc sau khi babysit khi chúng có ích cho cả nhóm nhưng chưa chín muồi. Ưu tiên đưa các ứng viên lặp lại lên mục phía trên khi nhiều PR xác nhận mẫu đó.

### Tự cài đặt lại thủ công hành vi gốc của trình duyệt

- Độ tin cậy: candidate
- Bỏ qua khi: Hầu như không bao giờ. Khi một diff thay thế hành vi gốc của trình duyệt bằng bản tự làm tương đương (sticky gốc → bản sao định vị bằng JS, đích cuộn gốc → chuyển tiếp sự kiện wheel/touch, che khuất theo thứ tự vẽ → masks/clip-path), các phát hiện lỗi logic của Bugbot đối với đoạn mã đó luôn nhất quán là lỗi thật.
- Không bỏ qua khi: Phát hiện liên quan đến lỗ hổng chuyển tiếp sự kiện (wheel deltaMode, kéo chạm, cuộn nối tiếp ở mép, dung sai chạm), lệch hit-testing của mask/clip, hoặc đua thời điểm trạng thái giữa observer và React trong đoạn mã đó. Mặc định là sửa.
- Tín hiệu ví dụ: "masks do not affect hit-testing", "overlay blocks wheel scroll", "ignores deltaMode", "runs in the IntersectionObserver callback before React applies state".
- Nguồn: một PR về sticky-occlusion: sáu lượt Bugbot, khoảng mười tám phát hiện, tất cả đều được sửa thay vì bác bỏ.

### Nhận định lệch contract-test có thể xác minh rất rẻ — chạy test trước

- Độ tin cậy: candidate
- Bỏ qua khi: Không bao giờ bỏ qua chính bước xác minh; nó chỉ tốn một lệnh. Khi một PR
  ship một contract test ghim chặt lời văn giao thức hoặc tài liệu (regex trên
  một SKILL.md, snapshot lời văn tài liệu), và Bugbot khẳng định "test không còn
  khớp tài liệu" (hoặc ngược lại), hãy chạy bài test đó trên đầu PR trước khi
  phân loại. Kết quả đỏ xác nhận nhận định bằng thực nghiệm; kết quả xanh là
  phản chứng cụ thể cho câu trả lời bác bỏ.
- Không bỏ qua khi: n/a — đây là lối tắt xác minh, không phải một mẫu bác bỏ.
  Lưu ý rằng thói quen nghiêng về bác bỏ ở các lượt lặp lại sẽ sai ở đây:
  các bài test ghim lời văn bị lệch chính BỞI VÌ các vòng sửa trước đã viết lại lời văn.
- Tín hiệu ví dụ: "Contract test omits the pre-fix wait" trên một PR mà các commit
  sửa trước đó đã đổi câu chữ đoạn được ghim; lượt chạy test trên đầu PR trượt tại
  đúng câu khẳng định được trích dẫn.
- Nguồn: một PR ghim lời văn với tám lượt Bugbot; nhận định đó là thật ở
  lượt 7 dù mọi lượt trước đó đều đã sửa và đóng.

### Phát hiện review bảo mật lỗi thời đã được sửa ở phần sau cùng PR

- Độ tin cậy: candidate
- Bỏ qua khi: Một lượt review bảo mật bằng agent (hoặc tương tự) nói thiếu lệnh gọi authz/validation, và đầu PR hiện tại đã bao gồm rõ ràng đúng chốt kiểm tra đó (kèm test), thường được thêm ở một commit gia cố sau khi lượt review chạy.
- Không bỏ qua khi: Helper được trích dẫn là no-op với chủ thể đang xét, bước kiểm tra chạy sau tác dụng phụ mà nó bảo vệ, hoặc thiếu độ phủ cho chủ thể được nêu.
- Tín hiệu ví dụ: Một phát hiện HIGH "missing authorization check" trong khi đúng chốt bảo vệ đó đã được gọi trước tác dụng phụ trên đầu PR.
- Nguồn: một PR webhook-endpoint có commit gia cố nằm sau lượt review.

### Nới rộng điều kiện lỗi cố tình thu hẹp sẽ che giấu lỗi thật

- Độ tin cậy: candidate
- Bỏ qua khi: Phát hiện yêu cầu mở rộng một điều kiện lỗi hẹp (một
  `errno`, mã lỗi, hoặc lớp trạng thái cụ thể) thành bắt mọi lỗi, trong khi độ hẹp đó
  mã hóa một sự phân biệt thực sự. Hình dạng chuẩn mực là một fallback phụ thuộc
  được chặn theo `ENOENT`: "binary chưa được cài" là tình huống khác với
  "lệnh đã chạy và thất bại". Thử lại với mọi mã thoát khác không sẽ chạy lại một
  lỗi hợp lệ (không tìm thấy, auth hết hạn, mạng) sang nhánh fallback
  rồi báo lỗi của fallback, che giấu lỗi thật.
- Không bỏ qua khi: Điều kiện hẹp bỏ sót một trường hợp thuộc CÙNG một nhóm
  (một errno "binary không dùng được" khác như `EACCES`, một lỗi tầng truyền tải
  khác), nhánh chưa xử lý làm mất dữ liệu hoặc để lại trạng thái dở dang, hoặc lần thử lại
  có tính lũy đẳng VÀ lỗi gốc vẫn được đưa ra.
- Tín hiệu ví dụ: "only retries when X fails with ENOENT … never tries the
  fallback even when a working Y exists", trỏ vào mã mà fallback của nó
  tồn tại cho một phụ thuộc bị thiếu chứ không phải một thao tác thất bại.
- Nguồn: một PR đổi tên CLI có fallback tồn tại cho một binary bị thiếu thay vì
  một lệnh bị lỗi.
