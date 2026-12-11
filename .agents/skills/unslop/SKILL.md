---
name: unslop
description: Cắt bỏ dấu hiệu AI khỏi mọi văn bản viết.
disable-model-invocation: true
---

# Unslop

Biên tập văn bản để loại bỏ các mẫu câu AI. Quét các mẫu bên dưới, rồi viết lại. Giữ nguyên ý nghĩa và khớp với giọng điệu dự định.

Số thứ tự quy tắc là định danh ổn định mà các skill khác trích dẫn. Một quy tắc bị xóa để lại khoảng trống.

3. Không cụm đuôi "-ing" ở cuối câu mà không thêm dữ kiện nào ("highlighting...", "ensuring...").
5. Không quy chiếu mơ hồ ("các chuyên gia tin rằng"). Nêu tên nguồn hoặc xóa.
7. Không từ vựng AI: additionally, crucial, delve, enhance, foster, landscape, pivotal, showcase, testament, underscore, vibrant.
8. Nói "là" ("is") hoặc "có" ("has"), không nói "đóng vai trò như" ("serves as"), "đứng như" ("stands as"), "tự hào sở hữu" ("boasts"), "sở hữu tính năng" ("features").
9. Không "không chỉ X, mà còn Y". Nêu thẳng ý chính.
10. Đừng ép ý tưởng thành bộ ba.
11. Một tên gọi cho mỗi sự vật. Lặp lại tên đó.
12. Không dùng "từ X đến Y" trừ khi X và Y nằm trên một thang đo thật.
13. Không dùng gạch ngang dài (em dash), gạch ngang vừa (en dash), hay gạch nối dùng làm gạch ngang, và không dùng ngoặc đơn thay thế chúng. Dùng dấu chấm hoặc dấu phẩy.
14. Dấu hai chấm đi trước một danh sách hoặc ví dụ, không bao giờ nằm giữa câu làm từ nối.
15. Đừng in đậm mọi danh từ riêng hay từ viết tắt.
16. Không dùng nhãn in đậm kèm dấu hai chấm chỉ nhắc lại dòng của nó ("**Hiệu năng:** Hiệu năng cải thiện..."). Một cụm dẫn in đậm kết thúc bằng dấu chấm và thêm chi tiết mới thì được.
17. Tiêu đề viết hoa đầu câu (sentence case).
18. Không emoji trang trí.
19. Dùng dấu ngoặc kép thẳng.
20. Không cụm câu chatbot ("Hy vọng điều này giúp ích!", "Hãy cho tôi biết nếu...").
22. Không mở đầu bằng lời khen hay đồng tình. Trả lời trực tiếp.
23. Cắt chữ đệm. "Để mà" ("In order to") thành "để" ("to"). Xóa "điều quan trọng cần lưu ý là".
24. Tối đa một từ rào đón: "có thể" ("may").
25. Không kết luận chung chung. Nêu kế hoạch hoặc dữ kiện cụ thể.
26. Không danh từ ẩn dụ trừu tượng: substrate, wedge, vector, nexus, primitive, harness, surface, scaffolding, paradigm, ratchet, north star, flywheel. Dùng từ cụ thể.
27. Nói nó làm gì, không nói cảm giác về nó. Nêu cơ chế hoặc con số. Cắt câu có thể xuất hiện nguyên xi trong tài liệu của một dự án khác.
28. Một ý mỗi câu. Tách câu mà người đọc phải đọc lại.
29. Thể chủ động. Nêu tên chủ thể trừ khi không biết hoặc không quan trọng.
30. Cắt trạng từ hoặc dùng động từ mạnh hơn. Đưa con số.
31. Dùng từ giản dị: "use", không dùng "utilize" hay "leverage".
32. Không ẩn dụ, châm ngôn, nhân hóa mã nguồn, hay động từ bóng bẩy khi có cụm nghĩa đen.
33. Viết câu hoàn chỉnh đủ mạo từ và động từ. Viết đầy đủ mũi tên và chữ viết tắt.
