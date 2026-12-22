---
phase: 3
title: "Log, trace, dashboard và cảnh báo SLO"
status: done
updated: 2026-12-22
priority: P1
effort: 8h
dependencies: [1]
---

# 03 · Theo dõi được bài do người chấm vừa nộp

[Kế hoạch PA#5](plan.md) · [OpenSpec về vận hành](../../openspec/specs/service-operations/spec.md) · [Mã nguồn và test](../../openspec/PA5.md)

**Đã triển khai dashboard và cảnh báo.** Từ [phút 04:24](https://youtu.be/JFJ8ssHpuXg?t=264s), observer tra bài của sinh viên thứ hai qua `/live/operations`. [Lần kiểm tra ngày 21/12](../../docs/evidence/pa5-acceptance/2026-12-21.md#video-and-observer-lookup) trả về 13 span và 13 bản ghi log cho bài đó.

## Phạm vi theo dõi

- [x] Viết test quyền đọc và dữ liệu được hiển thị trước khi mở route. Tách vai trò chỉ đọc khỏi quyền sửa lab, điểm và vận hành. Không dùng tài khoản admin làm quyền xem dashboard. Chỉ chọn trường được phép. Loại khóa, nội dung request, cookie, thông tin sinh viên, prompt, phản hồi thô, source, test ẩn và lỗi provider chưa lọc. Kiểm tra bằng dữ liệu giả dễ nhận diện.
- [x] Tại Go API, tạo trace ID khi vào request và liên kết submission ID khi tạo bài. Lưu ngữ cảnh qua jobs, truyền tới judge và checker. Mỗi log có time, level, service, submission ID và trace ID. Bảo đảm truy vấn bằng submission ID tìm được cả bước HTTP đầu tiên. Giữ dữ liệu qua restart và suốt tuần chấm.
- [x] Ghi span có parent, bắt đầu, kết thúc, duration, trạng thái và attempt cho HTTP → chờ queue → judge trong sandbox → hard rules → từng lần gọi model → ghi verdict. Tách mốc có judge result khỏi mốc hoàn tất checker. Mỗi lần gọi ghi model, token hoặc chi phí, timeout và retry riêng. Kiểm tra trace của bài AC thực sự cần model và bài không đi qua model. Không tạo span giả.
- [x] Dashboard lọc theo thời gian và lab. Hiển thị request/s và lỗi, queue depth và tuổi job lâu nhất, thời gian judge, số lần gọi model, latency, lỗi và timeout, tỷ lệ unsure trên tổng verdict ràng buộc, chi phí thực so với cap. Dùng budget_reservations.settled_micros để đối soát sau khi xác minh ý nghĩa. Phân biệt tiền giữ chỗ, chi phí đã ghi nhận và số bài thực sự gọi model. Tránh đếm lặp khi retry.
- [x] **[SLO đã công bố](../../docs/contract/pa5-operations.md#judge-result-slo)** Trong cửa sổ 15 phút, ≥95% bài được nhận có kết quả judge trong 60 giây. Mỗi phút xét các bài đã đủ 60 giây quan sát trong cửa sổ 15 phút kết thúc cách hiện tại 60 giây. Bài chưa xong hoặc lỗi hạ tầng tính trượt. Không có bài thì báo thiếu dữ liệu. Cảnh báo khi tỷ lệ dưới 95%, lưu mẫu số, thời điểm firing và resolved, liên kết truy vấn. Giữ nguyên ngưỡng khi đánh giá các lần chạy tải. _(Đã triển khai, kiểm thử bền vững qua restart và công bố thống nhất trong `PA5.md`.)_
- [x] Dùng môi trường thử cùng cấu hình cảnh báo, tạm dừng worker trước một đợt nộp tổng hợp riêng. Quan sát cảnh báo thật, lưu lịch sử khớp timestamp trong log. Khởi động lại, xác minh hàng đợi hết, không tính trùng và cảnh báo đóng khi cửa sổ hồi phục. Không gây gián đoạn đợt tải chuẩn hoặc dịch vụ đang chấm. _(Đã kích hoạt và hồi phục 2 cảnh báo thật trên Azure HTTPS: Alert #1 diễn tập `10:42Z → 10:44Z` và Alert #3 phát sinh thật trong đợt đo tải `10:53Z → 11:29Z`, khớp 100% log tại `docs/evidence/pa5-azure/slo-alert-logs.jsonl`.)_

## Kết quả và giới hạn

- [Log ngày 13/12](../../docs/evidence/pa5-azure/slo-alert-logs.jsonl) ghi lúc cảnh báo #1 và #3 mở và đóng. [Run 4](../../load/RESULT.md#traces-alerts-and-model-spend) có 80 trace đầy đủ trên `b8d19ea`.
- Cảnh báo #63 mở trong [Run 5](../../load/RESULT.md#run-5-on-azure) và vẫn mở khi quan sát [Run 6](../../load/RESULT.md#run-6-on-azure). Chỉ 14/80 bài đạt 60 giây, dưới ngưỡng 76/80. Việc triển khai cảnh báo đã hoàn tất, mục tiêu độ trễ vẫn chưa đạt.
- Dashboard hiển thị lỗi model và tỷ lệ `unsure`. [Cảnh báo riêng cho checker](../../docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md#follow-up) còn ở mức đề xuất.
