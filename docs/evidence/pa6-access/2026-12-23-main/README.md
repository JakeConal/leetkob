# PA#6 F1 · Phân quyền theo lớp và đổi tài khoản

Ngày 23/12/2026, kiểm tra cục bộ tại [`841c5bcd9ca6769bcaca296d132cf14f731ed52b`](https://github.com/JakeConal/leetkob/commit/841c5bcd9ca6769bcaca296d132cf14f731ed52b) sau [PR #117](https://github.com/JakeConal/leetkob/pull/117). Cây mã nguồn trùng với đầu PR `4699a515bc532b422ff2549621a8a7d80de33250`. Web trả đúng SHA qua `/version`. [CI của PR](https://github.com/JakeConal/leetkob/actions/runs/51233163389) và [job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51233992369/job/158253973641) chạy riêng với các kiểm tra dưới đây.

## Năm phiên đăng nhập

Dùng Next.js production, Go API, PostgreSQL 18.7 riêng và Chromium 161.0.8219.4. Tạo tài khoản thử nghiệm bằng `cmd/provision`. Mở năm phiên trình duyệt độc lập và đăng nhập qua biểu mẫu. Đối chiếu lớp từ `/v2/auth/me`. TA A tạo lab đang mở bằng hai file JSON mẫu trong `apps/web/public`. Kiểm tra từng GET trước và sau khi tải lại. [Kết quả trình duyệt](local-browser.json) chỉ chứa thông tin phiên bản, vai trò và kết quả quan sát.

| Người kiểm tra | GET lab lớp A | GET queue | Form tạo lab A |
| -------------- | ------------- | --------- | -------------- |
| TA lớp A       | 200           | 200       | Có             |
| TA lớp B       | 404           | 404       | Không          |
| Admin          | 200           | 200       | Không          |
| SV1 lớp A      | 200           | 404       | Không          |
| SV2 lớp A      | 200           | 404       | Không          |

- TA B mở trực tiếp trang lab và queue đều chuyển đến `/live/not-found`. Admin có màn hình quản lý TA, xem được queue và không có nút Publish. TA A có nút Publish. Không thực hiện Publish trong F1.
- Mở tab thứ hai trong cùng profile của TA A. Chuyển sang TA B khi tab đầu đã nhập tiêu đề lab. Form biến mất, cả hai GET trả 404. Đăng nhập lại bằng TA A ở tab khác, đọc lab được và tiêu đề bản nháp đã trống.
- Lab trình duyệt chưa có bài nộp. Phần kiểm tra queue có dữ liệu bên dưới dùng một cơ sở dữ liệu thử nghiệm độc lập.

## Kiểm thử có thể chạy lại

[Xem lệnh](../../../../plans/pa6-final-demo/phase-01-build-audit.md#f1) và [kết quả đã lọc](local-tests.json). Sáu test Go chính và test con `official_sort-merge` chạy với `-race`, không bỏ qua. [T1](../../../../apps/backend/internal/httpapi/class_access_integration_test.go) dùng cookie đăng nhập và queue có hai finding lưu trong PostgreSQL. Judge, analyzer và phản hồi timeout được giả lập. TA khác lớp và TA đã mất quyền nhận lỗi giống ID không tồn tại ngoại trừ đường dẫn. Yêu cầu chưa đăng nhập trả 401. SV không xem được queue. Admin vẫn đọc được bằng chứng sau khi gỡ TA.

Chạy cả tám file `scripts/browser/*.test.mjs` với Playwright 1.66.1, cùng địa chỉ web cục bộ cho `ONBOARDING_TEST_ORIGIN`, `TA_PUBLISH_TEST_ORIGIN` và `OPERATIONS_TEST_ORIGIN`. Đạt 84/84. Các test này dùng fixture trình duyệt, tách khỏi năm phiên HTTP thật ở trên.

Từ thư mục gốc, sau khi đặt các biến theo kế hoạch, chạy cả tám file kiểm thử trình duyệt.

```sh
export ONBOARDING_TEST_ORIGIN="$WEB_ORIGIN"
export TA_PUBLISH_TEST_ORIGIN="$WEB_ORIGIN"
export OPERATIONS_TEST_ORIGIN="$WEB_ORIGIN"
node --test --test-concurrency=2 scripts/browser/*.test.mjs
```

Không gọi model và không thay đổi VM. Cần [diễn tập T1](../../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#f1) trên bản triển khai sẽ trình bày.
