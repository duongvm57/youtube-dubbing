---
name: maintain-formal-verification-skill
description: "Đưa kiểm chứng hình thức của dự án về đồng bộ với mã nguồn sau khi mã thay đổi: tìm các commit đã chạm vào mã được kiểm chứng, cập nhật mô hình, bộ kiểm thử hoặc tính chất để mô tả đúng mã hiện tại, chạy lại, và nói rõ mỗi lần trượt là độ lệch trong kiểm chứng hay lỗi trong mã. Dùng cho /maintain-formal-verification-skill, \"is the model still true to the code\", hoặc sau các lượt merge và refactor chạm vào mã được kiểm chứng mà chưa kiểm tra lại nó."
disable-model-invocation: true
---

# Maintain a formal verification skill

Một kiểm chứng hình thức chứng minh một tính chất của thứ nó mô tả. Khi mã thay đổi mà bản kiểm chứng không đổi, kiểm tra có thể tiếp tục pass trong khi nó đang mô tả đoạn mã không còn tồn tại. Kết quả pass đó là trường hợp nguy hiểm, vì nó trông giống một chứng minh. Skill này là vòng lặp bảo trì cho một skill kiểm chứng do `/create-formal-verification-skill` sinh ra, hoặc cho bất kỳ skill cục bộ nào của dự án chạy bộ kiểm tra mô hình, bộ chứng minh, hoặc bộ kiểm chứng mức mã trên đoạn mã được chỉ định. Skill cục bộ của dự án xử lý thay đổi mà agent tạo ra khi đang dùng chính skill đó. Skill này xử lý các thay đổi đã bỏ qua nó: các lượt merge, chỉnh sửa không dùng skill, và độ lệch tích tụ qua nhiều commit.

## Outcomes

Gán cho mỗi kiểm tra một kết quả, và nói rõ kết quả nào:

- **in sync**: không có thay đổi nào kể từ lần đồng bộ cuối làm đổi thứ kiểm tra mô tả, và kiểm tra pass.
- **updated**: mã đã thay đổi, kiểm chứng nay mô tả đúng mã mới, và kiểm tra pass.
- **bug**: kiểm chứng mô tả đúng mã hiện tại, và mã vi phạm tính chất. Đây là một phát hiện về mã nguồn. Nó không phải độ lệch.
- **blocked**: kiểm tra không thể đưa về đồng bộ hoặc không chạy được. Nêu chính xác lý do.

Một kiểm tra có thể vừa updated vừa bug: bản cập nhật làm cho kiểm chứng mô tả lại đúng mã nguồn, và sau đó tính chất trượt trên nó.

## Edit scope

Chỉ sửa phần kiểm chứng: mô hình, bộ kiểm thử, file tính chất, và bản thân skill kiểm chứng. Không bao giờ sửa mã sản phẩm trong lượt chạy, trừ khi người dùng yêu cầu. Khi một tính chất trượt trên mã hiện tại, không làm yếu tính chất hay mô hình để nó pass. Báo cáo lỗi trượt đó.

## Pass

1. **Tìm các kiểm tra.** Một skill kiểm chứng không có tên cố định, nên tìm nó theo chức năng của nó: một skill dự án chạy bộ kiểm tra mô hình, bộ chứng minh, hoặc bộ kiểm chứng khác trên mã được chỉ định. Đọc từng cái tìm thấy, hoặc cái người dùng gọi tên. Với mỗi kiểm tra, thu thập tính chất, đoạn mã nó bao phủ, các cận và giả định, câu lệnh chạy nó, và commit nơi nó được xác nhận lần cuối mô tả đúng mã. Nếu không tồn tại skill kiểm chứng nào, dừng lại và trỏ tới `/create-formal-verification-skill`. Nếu skill không ghi lại commit đồng bộ, dùng commit cuối cùng đã thay đổi các file kiểm chứng, và nói rõ bạn đã làm vậy.

2. **Chạy nguyên trạng.** Chạy mỗi kiểm tra một lần trước khi bạn thay đổi bất cứ gì, và ghi nhận kết quả. Một lần pass ở đây không cho bạn biết mã đúng. Nó cho biết mô tả cũ vẫn còn giữ. Một lần trượt ở đây có thể là độ lệch hoặc là lỗi. Không quyết định là cái nào trước bước 5.

3. **Đọc mọi thay đổi tới mã được bao phủ.** Diff các file được bao phủ từ commit đồng bộ tới commit hiện tại, và đọc từng thông điệp commit. Cũng tìm đoạn mã đã di chuyển: một hàm được bao phủ bị đổi tên, tách ra, hoặc chuyển sang file khác vẫn là mã được bao phủ. Cũng tìm mã mới chạm tới trạng thái mà kiểm tra bảo vệ, như một hàm mới ghi cùng các trường đó. Với từng thay đổi, xác định nó thuộc loại nào:
   - **Không ảnh hưởng.** Thay đổi không làm đổi bất cứ thứ gì kiểm chứng mô tả, như định dạng, comment, hoặc nhánh mã mà kiểm chứng không bao phủ. Kiểm tra điều này đối chiếu với mô hình hoặc bộ kiểm thử, không dựa vào thông điệp commit.
   - **Kiểm chứng không còn mô tả đúng mã.** Một bước từng là hành động không chia nhỏ được nay thành hai, một nhánh được thêm hoặc bỏ, một chốt kiểm tra di chuyển, một đường mới chạm tới trạng thái được bảo vệ, hoặc một giá trị nay có miền khác. Mô hình hoặc bộ kiểm thử phải thay đổi.
   - **Cam kết thay đổi có chủ đích.** Thay đổi làm đổi điều mã cam kết, và bằng chứng trong thay đổi cho thấy điều này có chủ ý: doc comment, test, changelog, hoặc thông điệp commit. Tính chất phải thay đổi, và bạn phải trích dẫn bằng chứng đó.
   - **Cam kết có thể đã bị phá vỡ.** Mã thay đổi, và không có bằng chứng nào nói cam kết đã đổi. Coi lỗi trượt theo sau là một ứng viên bug.

4. **Cập nhật từ mã nguồn, không từ kết quả.** Sửa mô hình hoặc bộ kiểm thử sao cho từng phần thay đổi lại trỏ tới mã mà người review có thể mở ra, và giữ một bước không chia nhỏ được trong mã là một bước trong kiểm chứng. Viết bản cập nhật từ mã trước khi chạy lại, và không uốn nó theo thứ làm kiểm tra pass. Chỉ thay đổi một tính chất cho cam kết đã thay đổi có chủ đích. Ghi lại lời văn cũ, lời văn mới, và bằng chứng. Giữ nguyên các cận trừ khi thay đổi làm chúng sai. Nếu bạn bắt buộc phải giảm một cận, nói rõ điều đó trong báo cáo.

5. **Chạy lại và đánh giá từng kết quả.**
   - **Pass:** kiểm tra nay có thể đang pass trên một mô tả đã mất khả năng trượt. Phá vỡ mã mới theo đúng kiểu tính chất bảo vệ, như xóa một chốt kiểm tra mới hoặc đảo thứ tự một bước mới, và xác nhận kiểm tra bắt được nó. Sau đó bỏ chỗ phá đi.
   - **Fail:** phát lại phản ví dụ trên mã thật, từng bước một. Nếu một bước không thể xảy ra trong mã, bản kiểm chứng sai. Sửa kiểm chứng, và nói rõ nó sai ở đâu. Nếu mọi bước đều có thể xảy ra, đó là một lỗi (bug). Nêu tên commit đã đưa nó vào, kể phản ví dụ thành chuỗi bước bằng chính lời của mã nguồn, và nêu tác hại trong một câu. Nếu một bài test rẻ hoặc bản tái hiện trên mã thật chứng minh được lỗi, thêm nó vào báo cáo làm bằng chứng. Không commit nó vào mã sản phẩm.

6. **Cập nhật skill kiểm chứng.** Cập nhật đoạn mã từng kiểm tra bao phủ, các câu lệnh, các cận, các giả định, và commit đồng bộ. Đặt commit đồng bộ về commit bạn vừa kiểm tra. Không dịch commit đồng bộ cho một kiểm tra bị blocked, và nói rõ điều đó trong báo cáo. Sau đó làm theo skill kiểm chứng một lần đúng như agent tiếp theo sẽ làm, để bạn biết các bước của nó vẫn chạy.

## Report

Cho người dùng biết, đối với mỗi kiểm tra:

- kết quả, và các commit bạn đã đọc;
- những gì đã thay đổi trong kiểm chứng và vì sao, kèm lý do ngắn cho từng thay đổi: mã đổi hình dạng, hay cam kết đổi có chủ đích (kèm bằng chứng);
- kết quả chạy lại, và chỗ phá bạn đã dùng để chứng tỏ kiểm tra sau cập nhật vẫn có thể trượt;
- từng lỗi (bug), bằng lời giản dị: phản ví dụ dưới dạng các bước theo lời mã nguồn, tác hại, và commit đã đưa nó vào;
- những gì kiểm chứng vẫn chưa bao phủ, bao gồm mã mới mà nó nên bao phủ nhưng chưa có.

Nói thẳng những lần trượt nào là độ lệch trong kiểm chứng và những lần nào là lỗi trong mã. Với một kiểm tra đã pass trước khi bạn cập nhật và trượt sau khi cập nhật, nói rõ rằng lần pass cũ nằm trên một mô tả đã lỗi thời.

Đặt các cập nhật kiểm chứng vào một thay đổi riêng, tách khỏi mọi bản sửa sản phẩm.
