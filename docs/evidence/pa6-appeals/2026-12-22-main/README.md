# PA#6 F9 · Điểm và phúc khảo sau Publish

[PR #107](https://github.com/JakeConal/leetkob/pull/107) được merge vào [main tại `1290670`](https://github.com/JakeConal/leetkob/commit/1290670329abfbeb5ccb4cbd54ca03c5c97babee). SHA đã kiểm tra là `1290670329abfbeb5ccb4cbd54ca03c5c97babee`. Nội dung các tệp trùng với commit cuối của PR `58458a7`.

## Bằng chứng

- [CI của PR](https://github.com/JakeConal/leetkob/actions/runs/51094245400) có 7 job đạt. Real model assessment vẫn tạm dừng. [Job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51095668528/job/157777044498) chạy với PostgreSQL và `npm test` theo [workflow](../../../../.github/workflows/quality.yml).
- [Kết quả cục bộ](local-tests.json) lưu sự kiện pass theo tên từ `go test -json` trên SHA đã merge. Có 8 test Go và 3 test con, không có test lỗi hoặc bỏ qua. Cả 72 test web đạt. Môi trường dùng Go 1.27.5, PostgreSQL 18.7 trong Docker tạm và cơ sở dữ liệu riêng cho mỗi ca tích hợp.
- Trong lần thử Chromium, `/version` của bản build production cục bộ trả đúng SHA đã merge. Next.js chuyển các yêu cầu đến API Go dùng PostgreSQL. Ba phiên tạm gồm chủ bài, bạn cùng lớp và TA. Dữ liệu bài AC và hai kết luận vi phạm được [dựng sẵn](../../../../apps/backend/internal/adapters/postgres/appeals_integration_test.go). Phiên và mã CSRF được tạo riêng cho lần thử, không lưu trong bằng chứng.

## Kết quả A1–A3

| Ca             | Thao tác                                                                     | Kết quả                                                                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1             | Trước Publish, SV gửi yêu cầu với UUID đúng định dạng chưa tồn tại.          | Chưa có điểm hay ID khoản trừ. API trả 404 `deduction-not-found`.                                                                                                            |
| A2             | Sau Publish, SV khác cùng lớp gửi yêu cầu với ID khoản trừ thật của chủ bài. | Cùng lỗi 404. Cả A1 và A2 đều không tạo phúc khảo, quyết định, replay, bản ghi kiểm toán hoặc sự kiện phúc khảo. Đọc phúc khảo của người khác cũng bị từ chối.               |
| A3 · Chấp nhận | TA gỡ khoản 7,00.                                                            | Điểm ban đầu là 0,00 vì tổng hai khoản trừ là 13,00. Còn trừ 6,00 nên điểm mới là 4,00, phiên bản 2.                                                                         |
| A3 · Bác       | TA giữ khoản 6,00 và ghi lý do.                                              | Điểm vẫn là 4,00, phiên bản 2. Sau khi kết nối lại, hai phía cùng thấy lý do, tài khoản xử lý và thời điểm của từng quyết định. Xử lý lại trả 409 `appeal-already-resolved`. |

[Test HTTP](../../../../apps/backend/internal/adapters/postgres/appeals_http_integration_test.go) dùng hai TA được phân công và đồng hồ kiểm soát được. Test kiểm tra thêm hạn 7 ngày, phát lại yêu cầu cũ và một lần điều chỉnh thủ công riêng sau A3. Trong trình duyệt, một TA xử lý cả hai yêu cầu. Chủ bài ở chiều rộng 390 px thấy một khoản trừ còn hiệu lực và hai quyết định sau khi tải lại. Sinh viên còn lại chỉ thấy điểm của mình.

## Chạy lại

Cài các phụ thuộc theo hướng dẫn của repo. Đặt `POSTGRES_URL` trỏ tới PostgreSQL dành riêng cho kiểm thử, có quyền tạo cơ sở dữ liệu tạm. Chạy hai lệnh sau từ thư mục gốc tại SHA đã kiểm tra.

```sh
(cd apps/backend && go test -race -count=1 -v ./internal/publication ./internal/httpapi ./internal/adapters/postgres -run '^(TestAppealWindow|TestResolveAppealGradeFromAllRemainingDeductions|TestAppealTextMatchesOpenAPIMaxLength|TestPA5AppealsHTTPFlow|TestPA5AppealsConcurrentChangesAndRollback|TestPA5AppealsBackfillRequiresMatchingOriginalDecision|TestPublishedResultFollowsCurrentSessionAndClass|TestPublishReplaysExactlyAndServesOnlyTheOwnerGrade)$')
npm test -w @leetkob/web
```

Các lệnh trên chạy bộ kiểm thử tự động. Phần trình duyệt là lần kiểm tra cục bộ riêng. Cần [diễn tập lại trên bản demo](../../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#f9). Không có lượt gọi model hay triển khai VM trong lần kiểm tra này.
