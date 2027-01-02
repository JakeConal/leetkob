---
title: PA5 solo plan
date: 2026-12-13
summary: "Kế hoạch dự kiến cho một người từ 13 đến 16/12, đã đối chiếu 6 tiêu chí PA5."
---

# PA5 solo plan

> **Ghi chú ngày 22/12/2026.** Nhật ký bên dưới giữ nguyên các giả định ngày 13/12, trước khi có thông báo đổi hạn. Xem [kế hoạch hiện hành](../261213-0724-pa5-final-build/plan.md) và [bằng chứng OpenSpec](../../openspec/PA5.md) để tra lịch và kết quả mới.

## Căn cứ

Đã đối chiếu brief lớp với main d495ad3. Người dùng xác nhận làm một mình. Sau hai lần cần đăng nhập, link chia sẻ Google Docs mới mở được rubric chính thức. Dịch vụ cần chạy đúng tag đến 22h ngày 23/12.

## Quyết định lập kế hoạch

Dùng luồng Go, PostgreSQL và Next.js hiện có. Giữ Publish của PA4, kiểm tra lại truy vấn điểm khi phúc khảo và xác minh polling 2 giây trước khi cân nhắc SSE. Dành 32h dự kiến cho cả 6 tiêu chí, gồm dashboard, cảnh báo SLO và container load/ chạy không mount. Thử tải nhỏ trước đợt 80 bài. Xem plans/261213-0724-pa5-final-build/plan.md.

## Trạng thái

Chỉ lập kế hoạch. Chưa chạy tải, triển khai, gọi model hoặc nộp bài.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
