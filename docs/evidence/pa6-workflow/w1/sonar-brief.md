# W1 · Xử lý SonarCloud trên main

**Giao việc ngày 23/12/2026** · Mốc trước khi sửa là [e54b118](https://github.com/JakeConal/leetkob/commit/e54b118cb5fca1d1a0362fc6832f870970dccf9c). [SonarCloud](https://github.com/JakeConal/leetkob/runs/158306288524) báo Security Rating on New Code mức E, yêu cầu A. Phạm vi dưới đây được chủ dự án duyệt sau khi xem kết quả và trước khi sửa mã.

## Yêu cầu và quyết định

> xử lý SonarCloud và củng cố W1 đi, nhớ cập nhật openspec và plans luôn

> Duyệt brief này, dùng mật khẩu PostgreSQL tạm cho CI và kiểm tra đường dẫn đầu vào

> Cho phép sửa template Azure trong repo nếu có thể giữ tương thích và không tạo chi phí mới

## Phạm vi được duyệt

- Sửa `.github/workflows/quality.yml`, `scripts/evaluation/sandbox-report.mjs`, `scripts/evaluation/team-eval.mjs` và `deploy/configure-nim.py`. Với `deploy/azure.json` áp dụng điều kiện ở trên. Có thể thêm test hồi quy và cập nhật tài liệu, OpenSpec, plans và AI-LOG.
- Giữ nguyên test cũ, nhãn, scorer, contract, sandbox, quyền CI, bảo vệ nhánh và ngưỡng SonarCloud. Không loại file, tắt quy tắc hoặc tự đánh dấu bỏ qua cảnh báo. Không đọc khóa, gọi model thật hoặc thay đổi VM.
- Trước khi giao sửa mã, truy vấn SonarCloud với `sinceLeakPeriod=true` trả 9 cảnh báo thuộc mã mới. Hai cảnh báo thuộc PostgreSQL trong CI, ba thuộc script đánh giá, một thuộc trình cấu hình và ba thuộc template Azure. Hai cảnh báo ngoài kỳ đánh giá ở `scripts/scan-secrets.mjs` nằm ngoài phạm vi.

## Điều kiện hoàn thành

1. Tái hiện lỗi bằng test hoặc kiểm tra cấu hình, sửa nguyên nhân, chạy lại test, kiểm tra diff và giữ nguyên dữ liệu official.
2. Merge qua PR khi CI đạt. Kiểm tra trực tiếp Security Rating on New Code trên SHA main sau merge. Mục tiêu là A. Ghi rõ kết quả thực tế và phần còn thiếu nếu không đạt.
3. Lưu SHA, kiểm tra trước và sau, quyết định của người duyệt, phạm vi Codex triển khai và liên kết bằng chứng qua PR tài liệu riêng.
