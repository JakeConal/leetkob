# PA#6 F3 · Nộp bài và khôi phục worker

Ngày 22/12/2026, kiểm tra cục bộ trên [`3915f3e8536e9f7b48887185b34d5c7aef7a5109`](https://github.com/JakeConal/leetkob/commit/3915f3e8536e9f7b48887185b34d5c7aef7a5109) sau [PR #111](https://github.com/JakeConal/leetkob/pull/111). Cây mã nguồn trùng với đầu PR `9dba3c210abd072329c53327161675bf2806a202`. Web trả đúng SHA qua `/version`. [CI của PR](https://github.com/JakeConal/leetkob/actions/runs/51106511408) và [job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51107935799/job/157820242337) là các lần chạy riêng.

## Q1 · Hai phiên sinh viên

Chạy Next.js production, các handler Go đăng ký trên máy chủ thử nghiệm, PostgreSQL 18.7 và tiến trình [worker](../../../../apps/backend/cmd/worker/main.go) riêng với hai luồng chấm, Docker sandbox và `MODEL_OFF=1`. Dùng dữ liệu lab và phiên thử nghiệm cục bộ. Dừng worker trước khi nộp, giữ API và cơ sở dữ liệu hoạt động.

- SV1 ở 375 px nộp chương trình C++ nhân đôi số đọc được. Trình duyệt mất phản hồi sau khi API trả 202. Bấm **Retry submission** với mã giữ nguyên. Hai phản hồi 202 có cùng ID và cùng khóa yêu cầu.
- SV2 ở 1280 px nộp chương trình luôn in 6. Hai sinh viên đều thấy Queued. Sau khi worker chạy lại, test mẫu cho AC ở cả hai bài. Test ẩn cho AC ở SV1 và WA ở SV2.
- [Dữ liệu trình duyệt và số đếm từ PostgreSQL](local-browser.json) ghi nhận không có lần điều hướng khung chính nào từ lúc gửi đến khi cả kết quả và lịch sử cập nhật. Sau đó tải lại trang chi tiết vẫn thấy AC và WA tương ứng.

| Thời điểm                   | Bài | Job chưa chạy | Job xong ở lần đầu | Verdict | Dòng kết quả test | Span sandbox | Span lưu thành công |
| --------------------------- | --: | ------------: | -----------------: | ------: | ----------------: | -----------: | ------------------: |
| Trước khi bật lại worker    |   2 |             2 |                  0 |       0 |                 0 |            0 |                   0 |
| Sau khi chấm                |   2 |             0 |                  2 |       2 |                 4 |            2 |                   2 |
| Sau lần khởi động tiếp theo |   2 |             0 |                  2 |       2 |                 4 |            2 |                   2 |

Kết luận mỗi bài chạy một lần áp dụng cho Q1. Nếu worker mất lease giữa chừng, lần chạy khác có thể tiếp quản. [Kiểm thử phục hồi](../../../../apps/backend/internal/adapters/postgres/job_recovery_integration_test.go) kiểm tra lần cũ không thể ghi kết quả sau khi mất quyền.

## Kiểm thử tự động trên cùng SHA

- [Sự kiện Go](local-tests.json) gồm 16 test và 3 test con đạt, không bỏ qua ca nào. Go 1.27.5 bật race detector. [Test Q1](../../../../apps/backend/internal/adapters/postgres/jobs_integration_test.go) dùng bộ chấm giả lập để giữ job ở bước judging, thử lấy job bằng worker khác và phát lại biên nhận trước và sau khi chấm. [Test Docker](../../../../apps/backend/internal/judge/live_test.go) chạy riêng ba chương trình nhỏ trong sandbox.
- 77 test web và 11 [test Chromium](../../../../scripts/browser/student-lab.test.mjs) đạt. Nhóm Chromium này dùng phản hồi HTTP giả lập để kiểm tra mất biên nhận, đổi mã, lỗi 429 và khôi phục sau lỗi 503.

## Chạy lại

Tại commit trên, dùng PostgreSQL thử nghiệm riêng qua `POSTGRES_URL` và Docker đủ điều kiện chạy sandbox. Cài phụ thuộc bằng `npm ci --ignore-scripts`. Chạy từ gốc repo. Lệnh cuối cần web chạy trên loopback, `TA_PUBLISH_TEST_ORIGIN` trỏ đến web đó, `TA_PUBLISH_PLAYWRIGHT_DIR` trỏ đến dự án có Playwright và `CHROME_PATH` trỏ đến Chromium.

```sh
(
  cd apps/backend
  go test -race -count=1 -json ./internal/submit ./internal/judge ./internal/adapters/postgres \
    -run '^(TestIdempotencyKeyAndUUID|TestHandlerDoesNotAcknowledgeAFailedCommit|TestStopSubmitRestartStoresOneVerdict|TestSubmissionAcceptanceAndJudgeRecovery|TestLateAttemptCannotCommitAndDuplicateDoesNotMultiply|TestInfrastructureFailureIsNotAStudentVerdict|TestMarkingSubmissionsProgressThroughIngress|TestLaterWAStaysCountedWhenEarlierACFinishesLast|TestEnrollmentDeadlineEdgesAndRollback|TestLeaseHeartbeatPreventsTakeoverAndExpiryAllowsFencedReclaim|TestExhaustedJudgeRecoveryPreservesReceiptFencesStaleAndUnblocksPublish|TestSandboxJudgeUsesFakeObservations|TestLiveTinyProgramsWhenDockerIsAvailable|TestWorkerRenewsLeaseWhileExecutingAndStopsBeforeCommit|TestWorkerDropsStaleAttempt|TestLabWriteRollsBackAndKeepsHiddenTestsPrivate)$'
)
npm test -w @leetkob/web
node --test scripts/browser/student-lab.test.mjs
```

Kiểm tra đủ 19 sự kiện pass có tên test và không có skip hay fail. Các lệnh trên chỉ chạy bộ test trong repo. Lần thử hai phiên dùng máy chủ tạm để tạo phiên và điều khiển worker cục bộ. Để diễn tập trên bản triển khai, dùng [quy trình F3](../../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#f3) với hai tài khoản và lab mới. Chưa kiểm tra đăng nhập, tạo lab hay điều khiển worker trên VM trong lần này.
