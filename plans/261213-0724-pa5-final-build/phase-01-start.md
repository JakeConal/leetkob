---
phase: 1
title: "Chuẩn bị máy, tài khoản và hợp đồng"
status: in-progress
priority: P1
effort: 3h
dependencies: []
---

# 01 · Điều kiện chạy và nộp bài

**Mục tiêu ngày 13/12** Loại trừ trở ngại về máy chủ, tài khoản, chi phí và cách thu thập bằng chứng trước khi dành thời gian cho UI. Xem [rubric PA5](https://docs.google.com/document/d/1VrVA4Ksy6z22P6qB-91W0geb8LY9BIfDtw-LNU1vW8M/edit?usp=sharing). Đường dẫn mã tính từ gốc repo.

- [ ] Người dùng xác nhận đủ credit Azure PA4 đến 23/12. Kiểm tra HTTPS, tên miền, TLS và dung lượng. Xác nhận lựa chọn NVIDIA NIM, kiểm tra riêng giá, giới hạn chi phí từng lab, quota ngày và khả năng chạy lại khi chấm. Không giả định URL hoặc giá PA4 còn đúng. Nếu máy không dùng được, chốt ngay máy Linux khác đáp ứng sandbox và thời gian hoạt động. _(Đã xác nhận credit Azure, giữ NVIDIA NIM và kiểm tra gọi thành công 1 bài mẫu ngày 13/12; còn xác minh lại HTTPS/TLS/dung lượng khi deploy PA5 và hạn mức NIM cho đợt 80 bài.)_
- [ ] Thêm quy tắc bỏ qua ACCESS.md và zip trước khi tạo tệp riêng. Dùng git check-ignore xác minh. Chuẩn bị tài khoản chấm riêng cho mỗi vai trò, TA, hai sinh viên cùng lớp, quyền đọc telemetry và bộ 80 sinh viên riêng. Chọn cách cấp thông tin bộ tải cho giảng viên qua ACCESS.md, không đưa vào image, mã, log hoặc repo. Không dùng mật khẩu cá nhân. _(Đã xong `.gitignore`, xác minh `git check-ignore`, triển khai `cmd/provision-pa5` và `deploy/PA5-ACCOUNTS.md`, kiểm thử tạo đủ 85 tài khoản local; còn chạy trên DB Azure và điền `ACCESS.md` riêng cho zip.)_
- [ ] Chạy `./scripts/run-local.sh --smoke` theo [hướng dẫn](../../scripts/LOCAL.md) trên Linux, model tắt. Kiểm tra 1 rồi 5 bài qua sandbox thật, đo thời gian mỗi vòng và tài nguyên. Kiểm tra tạo lab mới, deadline ngắn hợp lệ, Publish và xem điểm. Nếu máy hiện tại không hỗ trợ Landlock, dùng máy đáp ứng điều kiện. _(Đã chạy `scripts/pa5-smoke.mjs` và đo tải 80 bài qua sandbox Docker thật trên local, model tắt; còn xác minh trên máy chủ Linux/Azure hỗ trợ Landlock.)_
- [x] So sánh [API đang chạy](../../docs/contract/pa3-api.md) với [nháp v2 mục 6.7–6.8](../../docs/contract/v2/README.md). Chốt hợp đồng phúc khảo, lỗi trước Publish và sai chủ sở hữu, endpoint phiên bản, đọc telemetry và kết quả đo theo lab. Người dùng đã duyệt phạm vi API phúc khảo, observability và thay đổi database tương ứng. Ghi nhận phạm vi PA5 riêng khi cập nhật hợp đồng, không coi toàn bộ bản nháp v2 là đã duyệt. Xin phép trước khi thêm dependency runtime. Viết test hợp đồng trước hành vi. Cập nhật OpenAPI, apps/web/lib/live/paths.ts và scripts/openapi-drift-check.mjs theo phạm vi đã duyệt, giữ các kiểm tra cũ. _(Đã chốt `pa5-appeals*`, `pa5-operations*`, `/version`, cập nhật `appeal-paths.ts`, `operations-paths.ts`, và kiểm tra drift đạt 31 routes.)_
- [ ] Lập khung PA5.md, load/RESULT.md, SELF_ASSESSMENT_REPORT.md và AI-LOG.md. Tạo chỗ lưu bằng chứng theo SHA và UTC+7. Đặt trước đường dẫn video ổn định để sau khi tag có thể đưa bản quay thật lên mà không cần đổi commit. Không tự công khai hoặc gửi gì khi chưa được phép. _(Đã có khung `PA5.md`, `load/RESULT.md`, cập nhật mốc local trong `AI-LOG.md` và `docs/evidence/pa5-local/`; còn cập nhật `SELF_ASSESSMENT_REPORT.md`, điền bằng chứng public sau deploy và chốt URL video ổn định.)_

**Điều kiện chuyển bước** Có máy chạy mẫu, cách tạo lại lab tải, kế hoạch cấp quyền và thay đổi API đã được quyết định. Khi chờ duyệt có thể chuẩn bị fixture, test nội bộ và đọc lại bằng chứng CI. Nếu đợt 5 bài dự báo không kịp 15 phút, ưu tiên đo worker ở bước 03–04 ngay.
