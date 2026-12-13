---
phase: 3
title: "Log, trace, dashboard và cảnh báo SLO"
status: done
priority: P1
effort: 8h
dependencies: [1]
---

# 03 · Theo dõi được bài do người chấm vừa nộp

**Mục tiêu 20 điểm** Nhập đúng một submission ID mới để xem log, trace và thời gian từng bước. Đề cho phép trang tự xây. Với một người, ưu tiên trang chỉ đọc trong Next.js, dữ liệu có cấu trúc từ Go và PostgreSQL hiện có. Nếu đã có hệ thống giám sát đáp ứng đủ thì tận dụng nó. Không thêm hạ tầng chưa cần thiết.

- [x] Viết test quyền đọc và dữ liệu được hiển thị trước khi mở route. Tách vai trò chỉ đọc khỏi quyền sửa lab, điểm và vận hành. Không dùng tài khoản admin làm quyền xem dashboard. Chỉ chọn trường được phép. Loại khóa, nội dung request, cookie, thông tin sinh viên, prompt, phản hồi thô, source, test ẩn và lỗi provider chưa lọc. Kiểm tra bằng dữ liệu giả dễ nhận diện.
- [x] Tại Go API, tạo trace ID khi vào request và liên kết submission ID khi tạo bài. Lưu ngữ cảnh qua jobs, truyền tới judge và checker. Mỗi log có time, level, service, submission ID và trace ID. Bảo đảm truy vấn bằng submission ID tìm được cả bước HTTP đầu tiên. Giữ dữ liệu qua restart và suốt tuần chấm.
- [x] Ghi span có parent, bắt đầu, kết thúc, duration, trạng thái và attempt cho HTTP → chờ queue → judge trong sandbox → hard rules → từng lần gọi model → ghi verdict. Tách mốc có judge result khỏi mốc hoàn tất checker. Mỗi lần gọi ghi model, token hoặc chi phí, timeout và retry riêng. Kiểm tra trace của bài AC thực sự cần model và bài không đi qua model. Không tạo span giả.
- [x] Dashboard lọc theo thời gian và lab. Hiển thị request/s và lỗi, queue depth và tuổi job lâu nhất, thời gian judge, số lần gọi model, latency, lỗi và timeout, tỷ lệ unsure trên tổng verdict ràng buộc, chi phí thực so với cap. Dùng budget_reservations.settled_micros để đối soát sau khi xác minh ý nghĩa. Phân biệt tiền giữ chỗ, chi phí đã ghi nhận và số bài thực sự gọi model. Tránh đếm lặp khi retry.
- [x] **SLO đề xuất** Trong cửa sổ 15 phút, ≥95% bài được nhận có kết quả judge trong 60 giây. Mỗi phút xét các bài đã đủ 60 giây quan sát trong cửa sổ 15 phút kết thúc cách hiện tại 60 giây. Bài chưa xong hoặc lỗi hạ tầng tính trượt. Không có bài thì báo thiếu dữ liệu. Cảnh báo khi tỷ lệ dưới 95%, lưu mẫu số, thời điểm firing và resolved, liên kết truy vấn. Hiệu chỉnh mục tiêu có lý do sau đo thử, công bố một định nghĩa thống nhất trong PA5.md. _(Đã triển khai, kiểm thử bền vững qua restart và công bố thống nhất trong `PA5.md`.)_
- [x] Dùng môi trường thử cùng cấu hình cảnh báo, tạm dừng worker trước một đợt nộp tổng hợp riêng. Quan sát cảnh báo thật, lưu lịch sử khớp timestamp trong log. Khởi động lại, xác minh hàng đợi hết, không tính trùng và cảnh báo đóng khi cửa sổ hồi phục. Không gây gián đoạn đợt tải chuẩn hoặc dịch vụ đang chấm. _(Đã kích hoạt và hồi phục 2 cảnh báo thật trên Azure HTTPS: Alert #1 diễn tập `10:42Z → 10:44Z` và Alert #3 phát sinh thật trong đợt đo tải `10:53Z → 11:29Z`, khớp 100% log tại `docs/evidence/pa5-azure/slo-alert-logs.jsonl`.)_

**Nghiệm thu** Đăng nhập bằng tài khoản chấm chỉ đọc trên mạng ngoài, tìm log và mở trace của bài mới, kiểm tra đủ dashboard, có cảnh báo từng kích hoạt khớp log. Nếu trace đứt ở queue hoặc model chưa ghi chi phí, sửa trước đợt 80 bài. Ghi đường dẫn và chỉ dẫn thao tác vào PA5.md, thông tin truy cập chỉ ở ACCESS.md.
