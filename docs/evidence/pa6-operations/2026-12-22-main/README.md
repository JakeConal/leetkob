# PA#6 F11 · Theo dõi bài nộp từ HTTP đến kết quả

[PR #109](https://github.com/JakeConal/leetkob/pull/109) đã merge vào [main tại `dd4c07a`](https://github.com/JakeConal/leetkob/commit/dd4c07ab23388eeca2657c590764ccd2c11753df). SHA đã kiểm tra là `dd4c07ab23388eeca2657c590764ccd2c11753df`. Nội dung các tệp trùng với commit cuối của PR `937efb8`.

## Kết quả theo môi trường

- [CI trên PR](https://github.com/JakeConal/leetkob/actions/runs/51099689783) có 7 job đạt. Real model assessment vẫn tạm dừng. [Job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51101081306/job/157796114233) chạy với PostgreSQL và `npm test` theo [workflow](../../../../.github/workflows/quality.yml).
- [Sự kiện pass cục bộ](local-tests.json) được lọc từ `go test -json` trên SHA đã merge. Go 1.27.5 và PostgreSQL 18.7 trong Docker tạm. Có 13 test Go và 8 test con, không có test lỗi hay bỏ qua. Cả 75 test web đạt.
- Trên bản build production cục bộ có `/version` trùng SHA, Playwright 1.66.0 dùng Chromium Headless Shell đã cài sẵn (bản 1260) để chạy 12 test với HTTP giả lập cho [trang sinh viên](../../../../scripts/browser/student-lab.test.mjs) và [trang observer](../../../../scripts/browser/operations.test.mjs). Một trace ban đầu mới có kết quả judge. Khi checker hoàn thành, giao diện tự cập nhật và vẫn giữ mở chi tiết của bước lưu kết quả judge.
- Cũng trên bản build đó, một phiên observer tạm dùng API Go và PostgreSQL cục bộ. Ở chiều rộng 375 px, tra cứu lại cùng ID sau reload vẫn có 10 dòng log, AC, kết quả checker đã lưu, 0 lần gọi model và một trace liên quan. Một bài quá hạn xử lý được dựng riêng trong cơ sở dữ liệu thử để mở cảnh báo. Observer mở được cửa sổ số liệu toàn hệ thống từ cảnh báo đó.

## Phạm vi đã xác nhận

| Thành phần                                                                                            | Bằng chứng                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [HTTP và hàng đợi](../../../../apps/backend/internal/adapters/postgres/telemetry_integration_test.go) | Cùng một bài gửi hai lần với cùng khóa. Trace chính có 9 span từ POST, judge queue, sandbox, lưu AC đến checker queue, checker run, analyzer, hard rules và lưu kết quả. Lần gửi lại có gốc HTTP riêng. Sau khi kết nối lại, đối chiếu từng span với log tiến trình và dữ liệu observer. Judge và analyzer trả kết quả thử. |
| [Model và chẩn đoán](../../../../apps/backend/cmd/worker/model_telemetry_test.go)                     | Transport giả lập cho phản hồi đầu sai định dạng, lần sửa bị timeout. Hai lần thử có cùng cha và số thứ tự khác nhau. Không ghi token hoặc giá giả cho timeout. Lỗi ghi audit có ID bài, trace và span, không chứa prompt hay lỗi gốc.                                                                                      |
| [Quyền đọc](../../../../apps/backend/internal/httpapi/operations_test.go)                             | Cả ba endpoint yêu cầu phiên observer hợp lệ thuộc danh sách cho phép và không có lớp. Phiên thiếu hoặc sai nhận 401. SV thường, observer có lớp, TA và admin nhận 403.                                                                                                                                                     |
| [SLO và cảnh báo](../../../../apps/backend/internal/adapters/postgres/operations_integration_test.go) | Mẫu thử 1/4 mở một cảnh báo. Sau restart và mẫu rỗng cảnh báo vẫn mở. Mẫu có dữ liệu đạt mục tiêu đóng đúng cảnh báo đó. Ngưỡng 19/20 và cửa sổ 15 phút được kiểm tra [riêng](../../../../apps/backend/internal/operations/slo_test.go).                                                                                    |

## Chạy lại

Tại SHA trên, cài phụ thuộc theo hướng dẫn repo và đặt `POSTGRES_URL` trỏ đến PostgreSQL dành cho test có quyền tạo cơ sở dữ liệu tạm. Chạy hai lệnh sau từ thư mục gốc.

```sh
(cd apps/backend && go test -race -count=1 -v ./internal/telemetry ./internal/httpapi ./internal/operations ./internal/adapters/postgres ./cmd/worker -run '^(TestOperationalTraceAcrossDurableJudgeAndCheckJobs|TestHTTPSpanSurvivesBusyApplicationPool|TestOperationsMetricsAndTraceUseScopedDiagnosticData|TestOperationsSLORecordsOneDurableAlertAndResolvesAfterRecovery|TestSLOWindowAndThreshold|TestOperationsRequireDedicatedObserverSession|TestOperationsMetricsContract|TestOperationsTraceProblemsDoNotExposeRepositoryError|TestSubmissionIDRejectsEmptyLabID|TestSpanLogsPartialModelTokenCounts|TestWorkerTracesProviderAttemptsWithoutProviderPayloads|TestAuditFailureIdentifiesModelSpanWithoutPayload|TestOfflineWorkerNeverReadsProviderSettingsOrCredential)$')
npm test -w @leetkob/web
```

Để chạy bộ Chromium, đặt `TA_PUBLISH_PLAYWRIGHT_DIR` trỏ đến thư mục công cụ có Playwright và Chromium tương thích. Khởi động web ở `127.0.0.1:39551` rồi chạy lệnh sau.

```sh
OPERATIONS_TEST_ORIGIN=http://127.0.0.1:39551 TA_PUBLISH_TEST_ORIGIN=http://127.0.0.1:39551 node --test scripts/browser/operations.test.mjs scripts/browser/student-lab.test.mjs
```

Phiên observer với API Go được thử riêng. Không gọi dịch vụ model, chạy mã sinh viên hoặc triển khai VM trong lần thử cục bộ. Vẫn cần [nộp bài mới trước giám khảo](../../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#f11), đối chiếu từng lần gọi thực tế và mở dashboard, SLO cùng lịch sử cảnh báo.
