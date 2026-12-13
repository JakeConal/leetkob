---
phase: 5
title: "Phát hành pa5, video và gói nộp"
status: in-progress
priority: P1
effort: 5h
dependencies: [2, 4]
---

# 05 · Chốt phiên bản và gói nộp

## Trước tag

- [ ] Chuẩn bị từ ngày 13/12. Tạo trang hoặc endpoint hiển thị SHA thật từ bản build. Kiểm tra web, API và worker đồng bộ revision. Dựa trên [runbook Azure](../../deploy/AZURE.md), ghi cách deploy, vị trí cấu hình từng môi trường theo tên, health, sao lưu, kiểm tra restore trên DB riêng và quay về image trước. Không ghi giá trị bí mật. Sau khi được duyệt, thử trên môi trường được phép và kiểm tra HTTPS từ mạng ngoài. _(Đã triển khai endpoint `/version`, nối `PA5_OBSERVER_IDS`/`LEETKOB_COMMIT`/`WORKER_*_LEASE_SECONDS` trong `deploy/docker-compose.yml` + `deploy/.env.example` và khung `PA5.md`; còn deploy Azure, kiểm tra restore/rollback và xác minh HTTPS từ mạng ngoài.)_
- [ ] **AI-LOG.md** ghi trong lúc làm cả bốn phần deploy, dashboard và alert, script tải, post-mortem. Mỗi phần có công cụ, Changed / Rejected cụ thể và bằng chứng. Ví dụ có thật từ lúc lập kế hoạch là đề xuất đặt script ở scripts/e2e được sửa theo mục 4 yêu cầu load/Dockerfile. Ghi thêm một lỗi triển khai của trợ lý nếu có và test hoặc dòng log phát hiện. Ghi model production thực tế và chi phí một lab từ metrics, không ước lượng theo PA4. _(Đã ghi phần triển khai, rà soát, lỗi đã sửa và kiểm thử local trong `AI-LOG.md`; còn bổ sung phần deploy Azure, alert thật và chi phí model production thực tế sau đợt đo public.)_
- [ ] **PA5.md ở root** có URL public, cách xem phiên bản, deploy, cấu hình, rollback, link FAQ đã dùng, cách chạy sáu bước, link công cụ chỉ đọc, SLO và lịch sử alert, lệnh container, link load/RESULT.md, post-mortem và đường dẫn ổn định tới video. Chuẩn bị URL cố định trỏ đến bản ghi có thể cập nhật sau tag. Không tự tham chiếu SHA của commit đang viết. Ghi SHA thật của lần đo, phân biệt với SHA phát hành nếu sau đó chỉ thêm tài liệu. _(Đã tạo khung `PA5.md` đủ cấu trúc các mục; còn điền URL/SHA public, lịch sử alert thật, kết quả tải public và đường dẫn video ổn định trước khi tag.)_
- [ ] Cập nhật **SELF_ASSESSMENT_REPORT.md** theo mẫu Classroom cho PA5. Giữ bằng chứng PA4 trong lịch sử/tag. Sáu hàng đúng trọng số, mỗi hàng có điểm tự chấm và liên kết cụ thể, tổng /100 và phần chưa làm được. Không tự nhận điểm thiếu bằng chứng. Thiếu báo cáo bị trừ 10. Chênh +11–20, +21–30, trên +30 lần lượt trừ 3, 6, 10. Tự chấm thấp hơn từ 21 điểm bị trừ 3.
- [ ] Dùng PR từ sớm, chuẩn bị bản cuối trước trưa 16/12. Chạy lệnh dưới trên Linux hỗ trợ sandbox với PostgreSQL thử nghiệm riêng. Kiểm tra CI bắt buộc đúng SHA, job đánh giá tin cậy có timeout 90 phút. Không sửa nhãn, bỏ kiểm tra hay thay đổi bảo vệ nhánh. Xin phép trước chi phí model hoặc deploy ngoài máy. _(Đã vượt qua toàn bộ bộ lệnh kiểm tra local với Go `1.27.5` và PostgreSQL sạch; còn mở PR và xác minh toàn bộ CI trên Linux.)_

```sh
npm ci --ignore-scripts
(cd apps/backend && go mod download)
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
npm run security
```

## Sau khi bản cuối qua kiểm tra

- [ ] Khi được phép phát hành, tạo và push tag **pa5** trên commit chốt, giữ repo public. Đối chiếu `git rev-parse 'pa5^{commit}'` với phiên bản HTTPS. Kiểm tra tài khoản từng vai trò, quyền chỉ đọc và sáu bước trên đúng bản. Không di chuyển tag để thay bằng bản sửa sau hạn.
- [ ] **Sau khi tag** quay một video liên tục ≤10 phút trên URL public, đủ sáu bước ở 02. Chuẩn bị trước các phiên riêng, mã C++ và lab có hạn ngắn hợp lệ. Không quay mật khẩu, token hay dữ liệu thật. Dùng đường dẫn đã đặt trong PA5.md, kiểm tra bằng phiên người chấm. Video là phương án dự phòng khi dịch vụ không truy cập được.
- [ ] Chuẩn bị bản sao sạch có .git và tag, loại file môi trường, log riêng, cache, node_modules và cấu hình nhạy cảm. Người dùng cung cấp ACCESS.md riêng vào bản zip, tuyệt đối không commit hoặc in nội dung. Kiểm tra có đủ tài khoản chấm, SV2, quyền quan sát chỉ đọc và cách chạy tải. Xác minh git ls-files không có ACCESS.md và git check-ignore nhận tệp.
- [ ] Zip theo **MSSV1-MSSV2-...\_tổng.zip** với MSSV nhóm đăng ký xếp tăng dần, nếu đăng ký cá nhân dùng **MSSV_tổng.zip**. Kiểm tra sau giải nén có .git, tag, PA5.md, ACCESS.md, báo cáo tự chấm khớp tên zip, load/ và post-mortem. Một thành viên nộp một lần bằng tài khoản MSSV@student.hcmus.edu.vn. Không tự gửi bài thay người dùng.

## Tuần chấm

Giữ đúng bản pa5 và quyền truy cập từ 17/12 đến **22h ngày 23/12/2026**. Theo dõi HTTPS, thời gian khởi động dưới 60 giây, phiên bản, quota và dung lượng. Nếu lỗi, khôi phục đúng bản đã tag. Hai lần kiểm tra khác ngày, cách ≥6 giờ. Nếu cả hai thất bại, mục 1 bằng 0, ba mục 2–4 tối đa 17 mỗi mục dựa trên video và RESULT.md. Sau kỳ chấm, lên lịch thu hồi tài khoản thử và dọn dữ liệu theo quyền được cấp, giữ bằng chứng đã lọc.
