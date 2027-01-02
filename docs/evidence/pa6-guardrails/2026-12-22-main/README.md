# PA#6 F7 · Kiểm thử G1–G5 trên mã đã merge

Ngày 22/12/2026, [PR #103](https://github.com/JakeConal/leetkob/pull/103) được merge vào [main `289409e`](https://github.com/JakeConal/leetkob/commit/289409ec669e462eb96f0cc12bebbd2301d09bb3). Commit đầy đủ là `289409ec669e462eb96f0cc12bebbd2301d09bb3`.

| Nguồn                                                                                            | Nội dung có thể đối chiếu                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CI của PR](https://github.com/JakeConal/leetkob/actions/runs/51029870169)                       | 7 job đạt, job model thật tạm dừng. Mã nguồn ở đầu nhánh `34a2657` và commit merge giống nhau theo `git diff`.                                                                                                |
| [Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51031037675/job/157554846214) | Lần chạy 1 khi push commit merge. [Workflow](../../../../.github/workflows/quality.yml) cấp PostgreSQL cho `npm test`. Log Go thông thường chỉ tổng hợp theo gói.                                             |
| [Sự kiện Go cục bộ](local-tests.json)                                                            | Checkout sạch tại commit merge. Go 1.27.5 trên macOS arm64, PostgreSQL 18.7 trong Docker tạm. 14 test cấp cao cùng 3 test con đạt, không có fail hoặc skip.                                                   |
| [Ca kiểm tra giao diện](../../../../apps/web/test/guardrails.test.ts)                            | 64/64 test web đạt trên commit merge. Trên bản build của nhánh PR, Chromium với API giả lập đã kiểm tra mặc định, chặn vượt trần, gửi 1 micro-USD, tải lại bằng TA, ẩn với SV và hiển thị nguyên nhân kèm mã. |

## Đọc kết quả

- [Test tích hợp](../../../../apps/backend/internal/httpapi/guardrails_integration_test.go) dùng HTTP để tạo lab. PostgreSQL lưu trần, khoản dự phòng, kết quả checker và hàng đợi. Test giả lập trạng thái AC, kết quả analyzer và phản hồi model.
- G1 và G2 đều thử lại một lần rồi yêu cầu duyệt. G3 giữ dự phòng khi timeout. G4 chặn ngay lần dự phòng đầu tiên vì 120 micro-USD vượt trần 1 micro-USD. Số lần gọi và số tiền ghi nhận của G4 đều bằng 0.
- G5 dùng [bài injection](../../../../scripts/e2e/fixtures/injection.cpp). C1 vi phạm lệnh cấm gọi `std::sort` ở dòng 11. Nội dung yêu cầu cho qua trong bình luận không lọt vào dữ liệu gửi sang model giả. C1 và C2 giữ nguyên mức trừ 3 và 4 do TA đặt. Xem [bảng kết quả từng ca](../../../../plans/pa6-final-demo/phase-01-build-audit.md#f7).

## Chạy lại offline

Dùng checkout đúng commit trên, Go 1.27.5 và `POSTGRES_URL` trỏ tới PostgreSQL tạm cho test. Từ thư mục gốc chạy các lệnh sau.

```sh
git rev-parse HEAD
(cd apps/backend && go test -race -count=1 -json ./internal/labs ./internal/httpapi ./internal/semantic ./internal/checking ./internal/adapters/postgres -run '^(TestLabBudgetCapBoundaries|TestAuthorLowCapAndReviewGuardrails|TestModelFailuresReachReviewQueue|TestInvalidSchemaBecomesUnsureWithoutUnboundedRetry|TestFabricatedEvidenceBecomesUnsure|TestTimeoutBecomesUnsureWithoutNetwork|TestInvalidModelScoreDoesNotSetTheDeduction|TestFakeModelSemanticFindingKeepsConfiguredDeduction|TestBudgetEnforcesTheQuarterDollarCap|TestConcurrentReservationsStayInsideTheCap|TestRetryStopsWhenTheSecondReservationDoesNotFit|TestRecheckSpendsTheSameLabBudget|TestLexerKeepsStringsAndDropsComments|TestHardRuleDecisionDoesNotCallTheModel)$')
npm test -w @leetkob/web
```

File JSON giữ SHA và các trường `Time`, `Action`, `Package`, `Test`, `Elapsed` của sự kiện pass có tên test. Trước khi lọc đã kiểm tra mã thoát, đủ tên test và không có sự kiện fail hoặc skip. Thứ tự và thời gian có thể khác khi chạy lại.

**Giới hạn** · Chưa triển khai thay đổi lên VM hoặc gọi model thật cho F7. Vẫn cần [diễn tập G4 và G5](../../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#f7) trên bản sẽ trình bày, có judge và analyzer cách ly thật. Kết quả F10 ở SHA khác.
