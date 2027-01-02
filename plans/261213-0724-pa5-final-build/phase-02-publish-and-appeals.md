---
phase: 2
title: "Công bố điểm và phúc khảo"
status: done
updated: 2026-12-22
priority: P1
effort: 9h
dependencies: [1]
---

# 02 · Luồng sinh viên và TA

[Kế hoạch PA#5](plan.md) · [OpenSpec về Publish](../../openspec/specs/lab-publishing/spec.md#requirement-production-publication-remains-isolated-from-compatibility-data) · [OpenSpec về phúc khảo](../../openspec/specs/grading-and-appeals/spec.md) · [Mã nguồn và test](../../openspec/PA5.md)

**Đã quay đủ 6 bước trên tag `pa5` ngày 18/12.** [Video và mốc thời gian](../../PA5.md#6-walkthrough-recording-ai-log-and-self-assessment) cho thấy yêu cầu sớm và sai chủ đều trả `404 deduction-not-found`. TA bác C1, sau đó chấp nhận C2 trên khoản trừ khác. Điểm của sinh viên thứ hai tăng từ 3 lên 7 ở phiên bản 2.

## Quy tắc đã triển khai

- [x] Chạy lại các ca publication trong apps/backend/internal/httpapi và adapters/postgres. Trước hạn, còn bài chưa xử lý hoặc review bắt buộc đang chờ đều chặn Publish. Sau hạn và đủ review, TA bấm Publish một lần. Kiểm tra công bố đồng thời và tính riêng tư trước công bố. Mô phỏng mất phản hồi sau commit rồi restart API, thử lại cùng khóa và tải lại trang. Xác nhận chỉ một lần công bố, một audit và một phiên bản điểm ban đầu. UI phải nhận biết trạng thái đã công bố.
- [x] Theo phạm vi PA5 đã duyệt ở 01, chuyển [fixture appeals, grades, publication](../../docs/contract/v2/fixtures/scenarios) phù hợp thành test HTTP và tích hợp PostgreSQL. Kiểm tra đúng chủ sở hữu, TA đúng lớp, lý do trống, hai yêu cầu đồng thời, sai revision và khôi phục sau restart.
- [x] Trong apps/backend/db, thêm migration tương thích dữ liệu cũ. Dùng published_deductions.id làm khóa liên kết duy nhất cho phúc khảo. Giữ ảnh chụp công bố gốc, ghi quyết định và lịch sử riêng. Kiểm tra cách lấy dòng chứng cứ gốc đúng phiên bản từ finding tại Publish. Nếu thiếu dữ liệu cũ, báo rõ và lập phương án chuyển đổi có kiểm chứng.
- [x] Tách quy tắc thuần trong apps/backend/internal, truyền clock và repository. Sinh viên chỉ khiếu nại một lần cho mỗi khoản trừ đã công bố của mình, có ít nhất một câu giải thích, trong [publishedAt, publishedAt + 7 ngày). Chặn đúng mốc cuối. Retry cùng khóa và cùng nội dung trả kết quả cũ sau khi kiểm tra quyền, kể cả sau hạn.
- [x] TA quyết định kèm lý do trong một giao dịch. Khóa theo điểm sinh viên, kiểm tra trạng thái và phiên bản. Chấp nhận thì loại khoản trừ khỏi phép tính, tính lại từ toàn bộ khoản còn hiệu lực, giữ phần điều chỉnh đã duyệt, giới hạn 0–10 và thêm phiên bản. Từ chối giữ nguyên điểm. Lưu audit và sự kiện trong cùng giao dịch. Không mở lại hoặc đổi mốc công bố.
- [x] Sửa cách đọc Grade trong adapters/postgres/publication.go để điểm và khoản trừ cùng phiên bản. Không để truy vấn hiện tại trả cả khoản đã gỡ như khoản còn hiệu lực. Ví dụ hai khoản 7 và 6 cho điểm 0, gỡ khoản 7 thì còn 4. Kiểm tra rollback giữa các bước và quyết định đồng thời trên hai khoản khác nhau.
- [x] Nối HTTP và apps/web/components/live/published-result.tsx, màn hình TA và apps/web/lib/live. Hiện lý do, chứng cứ, hạn, trạng thái và kết quả. Khóa gửi lặp, làm mới điểm sau quyết định, hỗ trợ bàn phím và màn hình nhỏ theo docs/design/theme.md. Giữ DTO grades/me cũ và test cấm lộ source, evidence nội bộ trong httpapi/publication_test.go. [API chi tiết](../../docs/contract/pa5-appeals.md) kiểm tra quyền riêng, chỉ trả số dòng chứng cứ và trường công khai sau Publish. Hiển thị dòng tương ứng từ bản nộp của chính chủ. Kiểm tra không serialize finding nội bộ.

## Kịch bản chấm trực tiếp và quay video

1. TA tạo lab mới có test, một ràng buộc luật cứng và một cần model, từng ràng buộc có mức trừ. Dùng thời hạn ngắn hợp lệ đủ cho hai bài. Chạy thử bằng lời giải khác fixture mẫu.
2. SV1 nộp bài đúng, SV2 nộp bài qua test nhưng vi phạm. Hiện queued từ phản hồi nộp thành công, sau đó đọc trạng thái thật đến kết quả cuối ở cả hai trang. [Polling](../../apps/web/lib/live/submission-polling.ts) chạy mỗi 2 giây, thử lại khi mất kết nối tạm thời và dừng khi đã có kết quả cuối hoặc lỗi hạ tầng. SV2 thử khiếu nại sớm, UI giải thích và API từ chối theo hợp đồng.
3. TA duyệt toàn bộ review bắt buộc, chờ hết hạn, bấm Publish. Không thay đồng hồ hay tắt gate để quay.
4. Mỗi sinh viên chỉ thấy điểm của mình, khoản trừ, dòng chứng cứ gốc và lý do nếu có. Trước Publish chỉ thấy kết quả judge theo FAQ-08.
5. SV2 phúc khảo, TA bác kèm lý do, SV2 đọc lý do. Theo FAQ-14 không mở lại. Dùng khoản trừ độc lập thứ hai hoặc lab khác để chứng minh chấp nhận làm đổi điểm, có người quyết định, thời điểm và lý do. Kiểm tra quyền TA chỉnh điểm có lý do riêng theo FAQ-12.
6. SV1 thử khiếu nại khoản của SV2. Kiểm tra lỗi theo hợp đồng bằng request đã xác thực đúng SV1, không đưa dữ liệu người khác vào UI. Cả hai ca từ chối phải không tạo bản ghi và không tiết lộ dữ liệu. Ghi tên lỗi RFC 9457 và URI tuyệt đối đã duyệt vào PA5.md, hướng dẫn tái hiện đã lọc thông tin phiên.

## Phạm vi kiểm tra

[Buổi diễn tập ngày 13/12](../../PA5.md#six-step-grading-walkthrough) dùng `b0f3b64`. Video chính thức dùng `7786b4d`. [Kiểm tra cục bộ ngày 21/12](../../docs/evidence/pa5-acceptance/2026-12-21.md#local-checks-on-the-tag) có 42 test trình duyệt với API mô phỏng. [Giai đoạn 05](phase-05-release-and-evidence.md) ghi riêng phần bằng chứng smoke test trên đúng tag còn cần đối chiếu.
