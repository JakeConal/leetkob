---
title: "LeeTKOB PA#6 · Demo cuối kỳ và vấn đáp cá nhân"
description: "Nghiệm thu 11 tính năng, 14 dòng quy trình AI, báo cáo và diễn tập."
status: in-progress
priority: P1
tags: [pa6, demo, oral, openspec]
created: 2026-12-22
---

# Kế hoạch PA#6

**Nộp link commit PDF trước 22:00 ngày 05/01/2027.** Google Meet bắt đầu lúc **08:00 ngày 07/01/2027** (giờ Việt Nam). Giữ nguyên nhóm PA#5, tối đa ba thành viên. Xem giờ dự kiến, giám khảo và link riêng trên Classroom. Rubric quy định hạn nộp và ngày thi. Các mốc chuẩn bị dưới đây là lịch đề xuất, nhóm có thể điều chỉnh.

[Bản đồ F1–F11 và W1.1–W4.3](../../openspec/PA6.md) · [OpenSpec](../../openspec/changes/complete-pa6-final-demo/proposal.md) · [Quyết định kỹ thuật](../../openspec/changes/complete-pa6-final-demo/design.md)

| Giai đoạn                                          | Lịch đề xuất                | Trạng thái ngày 23/12                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Điều kiện hoàn tất                                                                |
| -------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [01 · Kiểm tra sản phẩm](phase-01-build-audit.md)  | 22/12–03/01                 | [F3](phase-01-build-audit.md#f3) đạt cục bộ trên `3915f3e` · [F4](phase-01-build-audit.md#f4) đạt trên `c763f87` · [F5](phase-01-build-audit.md#f5) đạt cục bộ trên `0daaf0d` · [F7](phase-01-build-audit.md#f7) đạt offline trên `289409e` · [F8](phase-01-build-audit.md#f8) đạt offline trên `3ab562d` · [F9](phase-01-build-audit.md#f9) đạt offline trên `1290670` · [F10](phase-01-build-audit.md#f10) đạt trên `ecb6380` · [F11](phase-01-build-audit.md#f11) đạt offline trên `dd4c07a` | Xác định SHA, bằng chứng và mức đạt cho 11 tính năng. Ưu tiên F4, F10.            |
| [02 · Quy trình dùng AI](phase-02-llm-workflow.md) | 22/12–04/01                 | Đã có ví dụ và liên kết                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Mỗi dòng W có bằng chứng mở được hoặc ghi rõ thiếu. Tập trong 4 phút.             |
| [03 · Báo cáo](phase-03-self-assessment.md)        | Lấy mẫu ngay, chốt 04–05/01 | Chưa thấy mẫu PA#6 trong repo                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Nhóm thống nhất tỷ lệ, kiểm tra 25 dòng, xuất PDF và nộp link commit.             |
| [04 · Diễn tập](phase-04-demo-rehearsal.md)        | 31/12–06/01                 | Chưa diễn tập PA#6                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Thử từ lúc khởi động, đủ vai trò, có máy thay thế và video PA#5.                  |
| [05 · Vấn đáp](phase-05-oral-preparation.md)       | 22/12–07/01                 | Chưa đánh giá cá nhân                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Mỗi người tự tra được commit, test, quyết định, incident và giải thích input mới. |

## Thứ tự ưu tiên

1. Đến **22:00 ngày 30/12**, duy trì đúng tag [pa5](../../openspec/PA5.md). Song song rà mã, lấy mẫu, kiểm tra lịch sử AI và tập trên môi trường riêng. Không dừng dịch vụ đang được chấm.
2. Sau kỳ chấm PA#5, nhóm có thể giữ bản hiện tại hoặc chọn commit mới đã push. Chỉ triển khai hoặc gọi model tính phí khi được phép riêng. Tập thử trước lúc tự chấm để biết mục nào còn thiếu.
3. Ngày 05/01, ghi riêng SHA chứa PDF và SHA ứng dụng. Nếu cải thiện sau nộp, ghi thay đổi theo mã F/W và báo giám khảo ngay đầu buổi.
4. Ngày 07/01, vào Meet trước giờ dự kiến ít nhất 15 phút. Không dùng slide. Mỗi máy mở cùng commit, sẵn sàng chia sẻ toàn màn hình.

## Theo dõi trong repo

Cập nhật trạng thái giai đoạn tại bảng trên và dẫn chứng theo dòng trong [OpenSpec](../../openspec/PA6.md). Khi chạy thử, lưu thời gian, môi trường, SHA, kết quả thực tế và lỗi còn lại, không lưu thông tin đăng nhập. Theo dõi thay đổi và bằng chứng bằng các PR trong repo. Chưa có issue GitHub PA#6 gắn với change này.
