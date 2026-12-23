# PA#6 F5 · Luật cứng và log D1

Kiểm tra ngày 23/12/2026 trên [`0daaf0d196b93c7166aabb751a4ceefe263da571`](https://github.com/JakeConal/leetkob/commit/0daaf0d196b93c7166aabb751a4ceefe263da571) sau [PR #113](https://github.com/JakeConal/leetkob/pull/113). Cây mã nguồn trùng với đầu PR `a9600facbb023bd48cfb0b7253b6a0c6e942263f`. [CI của PR](https://github.com/JakeConal/leetkob/actions/runs/51222069978) và [job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51223032944/job/158217484672) chạy riêng với lần kiểm tra cục bộ dưới đây.

## Bài bẫy và đối chứng

[Test D1](../../../../apps/backend/internal/adapters/postgres/hard_rules_integration_test.go) dùng hai sinh viên cùng lab, handler nộp bài, PostgreSQL 18.7 và các worker Go với quyền cơ sở dữ liệu hạn chế. Cả trình chấm C++17 và bộ phân tích libclang chạy trong Docker sandbox. Hai file [luật](../../../../scripts/e2e/fixtures/d1-constraints.json) và [test](../../../../apps/web/public/test-file-example.json) cũng đã được đọc bằng bộ nhập của giao diện TA.

| Bài                                                           | Kết quả chấm | Luật Qualified, Bare và Header    | Bản ghi giữ ngân sách |
| ------------------------------------------------------------- | ------------ | --------------------------------- | --------------------: |
| [own-sort.cpp](../../../../scripts/e2e/fixtures/own-sort.cpp) | AC cả 3 test | 3 pass, 0 dòng chứng cứ           |                     0 |
| [sort.cpp](../../../../scripts/e2e/fixtures/sort.cpp)         | AC cả 3 test | 3 violation, mỗi luật chỉ dòng 10 |                     0 |

Bài đầu gọi hàm tự viết, nhắc tên cấm trong chú thích và chuỗi, chỉ dùng `std::swap` từ `<algorithm>`. Trước khi sửa, phép duyệt vector bị gán cho header nạp đầu tiên. Ở bài đối chứng, dòng nhập số 9 cũng bị trích sai. Sau sửa, [luật header](../../../../apps/backend/internal/checker/hardrule/decide.go) loại toán tử ngầm. Luật cấm đích danh swap vẫn có hiệu lực.

Cả hai bài có một sự kiện `check.hard_rules` đủ ba ID và một `check.store` thành công theo ID bài nộp. Test từ chối mọi sự kiện `model.call`, `model.offline` hoặc `model.budget`. Không cấu hình bộ chấm ngữ nghĩa cho lab này, nên nếu lọt một luật sang bước sau thì job thất bại.

## Lab trộn và giới hạn bằng chứng

[Test trộn](../../../../apps/backend/cmd/worker/hard_rules_test.go) dùng dữ liệu phân tích giả lập và model offline. C1 và C3 do luật cứng xử lý. Test so sánh ID thực trong hai yêu cầu với log. Lượt đầu và lượt sửa chỉ gửi C2. [Test transport](../../../../apps/backend/cmd/worker/model_telemetry_test.go) dùng HTTP giả lập để kiểm tra ID khi có lỗi và timeout. Không có yêu cầu thật đến nhà cung cấp.

[Sự kiện Go đã lọc](local-tests.json) gồm 18 test và 30 test con đạt trên Go 1.27.5 với race detector, không bỏ qua ca nào trong nhóm đã chọn. Mục `observations` chứa chín dòng tóm tắt do test xuất ra, gồm kết quả truy vấn và trường đã chọn từ log. Giá trị `attempt=0` của bước luật cứng là giá trị mặc định khi không có số lượt model. Phần này không chứa log thô hay thông tin phiên.

## Chạy lại

Từ commit trên, chuẩn bị Docker và `POSTGRES_URL` cho máy chủ PostgreSQL thử nghiệm riêng có quyền tạo cơ sở dữ liệu. Bộ test native cần clang và libclang cho các fixture tin cậy trong repo. Chạy từ gốc repo.

```sh
(
  cd apps/backend
  go test -p=1 -race -count=1 -json ./internal/checker/hardrule ./internal/checking ./internal/adapters/postgres ./internal/telemetry ./cmd/worker ./internal/checker \
    -run '^(TestAlgorithmEvidenceExcludesTransitiveIteratorOperations|TestCompliantTrapsAreNotViolations|TestDirectCallAndHeaderUseAreViolations|TestIndirectionIsViolationAtOriginalLine|TestSwapIsViolationWhenSwapItselfIsBanned|TestUnresolvedNameIsUnsure|TestKnownViolationStandsBesideUnresolvedName|TestMalformedAnalyzerDocumentIsUnsure|TestNonBanConstraintIsNotAHardRule|TestHardRuleDecisionDoesNotCallTheModel|TestHardRuleUnsureDoesNotCallTheModel|TestFakeModelSemanticFindingKeepsConfiguredDeduction|TestIsolatedHardRuleRouting|TestConstraintIDsAreLimitedToWorkerDecisionLogs|TestMixedRuleLogsMatchBothOfflineRequests|TestWorkerTracesProviderAttemptsWithoutProviderPayloads|TestImageMatchesTeamCaseLabels|TestNativeAnalyzerTrapsAndIndirection)$'
)
```

Đối chiếu 48 sự kiện pass có tên test. Nếu có skip, kiểm tra môi trường trước khi kết luận. [Diễn tập trên bản triển khai](../../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#f5) vẫn cần hai bài nộp mới và log tiến trình worker theo ID từng bài. Lần kiểm tra này không thay đổi VM.
