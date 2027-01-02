# PA#6 F2 · Tạo lab, lưu mức trừ và bảo vệ test ẩn

Ngày 23/12/2026, kiểm tra cục bộ trên [`747fa467b1aac8416e48a1f716129d9e782ed14d`](https://github.com/JakeConal/leetkob/commit/747fa467b1aac8416e48a1f716129d9e782ed14d) sau [PR #119](https://github.com/JakeConal/leetkob/pull/119). Cây mã nguồn trùng với đầu PR `d2845209331981011ea9d4c01acd1e07126f1155`. Bản Next.js production trả đúng SHA qua `/version`. [CI của PR](https://github.com/JakeConal/leetkob/actions/runs/51237255684) và [job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51238102078/job/158267646817) chạy riêng với kiểm tra cục bộ.

## Một lần tạo bị mất phản hồi

Dùng Chromium 161.0.8219.4, API Go và PostgreSQL 18.7 cục bộ. Bốn tài khoản thử nghiệm đăng nhập qua form trong các phiên độc lập. TA A mở lớp A, tạo lab sắp xếp với đề có dấu tiếng Việt và hai dòng, chọn lịch mở, nhập [ràng buộc](../../../../apps/web/public/constraint-file-example.json) và [test](../../../../apps/web/public/test-file-example.json). Đổi C1 từ 3 thành 1,25 và C2 từ 4 thành 2,75 ngay trên form. Kiểm tra ô nhập ở chiều rộng 375 và 1280 px.

1. Trình duyệt chuyển tiếp POST tới API, nhận 201 ở lớp kiểm thử rồi ngắt phản hồi trước khi giao cho giao diện.
2. TA bấm tạo lại trong cùng form, không đổi dữ liệu. Lần hai trả 201 với cùng khóa gửi và cùng ID lab. Chỉ lưu kết quả so sánh.
3. [Đối chiếu PostgreSQL và trình duyệt](local-browser.json) ghi nhận đúng một lab theo tiêu đề thử nghiệm, một bản ghi gửi lại, ba test trong đó hai test ẩn. Cơ sở dữ liệu lưu mức trừ 125 và 275 theo đơn vị 0,01 điểm.

## Sau khi tải lại

| Tài khoản          | Đọc lab | C1 · Cấm gọi std::sort | C2 · Tự cài merge sort | Test thấy được |
| ------------------ | ------- | ---------------------: | ---------------------: | -------------- |
| TA A               | 200     |                   1,25 |                   2,75 | sample-1       |
| SV1 lớp A, 375 px  | 200     |                   1,25 |                   2,75 | sample-1       |
| SV2 lớp A, 1280 px | 200     |                   1,25 |                   2,75 | sample-1       |
| TA B               | 404     |                      — |                      — | —              |

Cả ba phản hồi 200 đều khớp đề, lịch và lớp, có thông báo dùng model. Không thấy ID, đầu vào hay kết quả mong đợi của hai test ẩn trong phản hồi. Mở **Constraints** và **Sample tests** để kiểm tra dữ liệu hiển thị.

## Kiểm thử tự động

- [Kết quả đã lọc](local-tests.json) gồm 8 test Go chính và 19 test con với `-race`, không bỏ qua. [Test tích hợp F2](../../../../apps/backend/internal/httpapi/lab_setup_integration_test.go) kiểm tra dữ liệu sai bị từ chối, gửi lại, xung đột, nội dung test ẩn đã lưu và phân loại hai ràng buộc bằng bộ luật. Test con `official_sort-merge` dùng bộ dữ liệu chính thức.
- [Hướng dẫn chạy lại](../../../../plans/pa6-final-demo/phase-01-build-audit.md#f2) chỉ rõ môi trường. Bộ trình duyệt riêng dùng Playwright 1.66.1 với dữ liệu mô phỏng, đạt 88/88. Để chạy đủ tám file, đặt ba biến origin cùng trỏ tới web cục bộ.

```sh
export ONBOARDING_TEST_ORIGIN="$WEB_ORIGIN"
export TA_PUBLISH_TEST_ORIGIN="$WEB_ORIGIN"
export OPERATIONS_TEST_ORIGIN="$WEB_ORIGIN"
node --test --test-concurrency=2 scripts/browser/*.test.mjs
```

Phạm vi F2 kết thúc trước khi nộp bài. Không gọi model, không đổi VM. Cần [diễn tập trên bản triển khai](../../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#f2). Khóa gửi lại chỉ tồn tại trong form đang mở. Nếu tải lại trang sau lỗi, kiểm tra danh sách lab trước khi tạo lại.
