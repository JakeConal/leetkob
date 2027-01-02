# PA#6 F8 · Từ hàng đợi duyệt đến công bố điểm

[PR #105](https://github.com/JakeConal/leetkob/pull/105) được merge ngày 22/12/2026 vào [main tại `3ab562d`](https://github.com/JakeConal/leetkob/commit/3ab562d23fb3d12936926db6ef117983f71e513a). SHA đã kiểm tra là `3ab562d23fb3d12936926db6ef117983f71e513a`.

## Bằng chứng theo môi trường

| Nguồn                                                                                                | Phạm vi                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CI trên PR](https://github.com/JakeConal/leetkob/actions/runs/51086267782)                          | 7 job đạt. Real model assessment tạm dừng. `git diff 19ce250 3ab562d` không có thay đổi.                                                                                                                                                                    |
| [Job Test sau merge](https://github.com/JakeConal/leetkob/actions/runs/51087647320/job/157748979298) | Lần chạy 1 khi push main. [Workflow](../../../../.github/workflows/quality.yml) cấp PostgreSQL cho `npm test`, bao gồm `go test -race ./...`.                                                                                                               |
| [Kết quả cục bộ theo tên test](local-tests.json)                                                     | Checkout sạch của SHA đã merge, Go 1.27.5 trên macOS arm64, PostgreSQL 18.7 trong Docker tạm. 16 test Go và 17 test con đều đạt. Không có fail hoặc skip. Cả 67 test web đạt.                                                                               |
| Giao diện                                                                                            | Chromium trên bản build production của nhánh PR, dùng API giả lập. Trang đầu chỉ có pass ngoài mẫu, Publish bị khóa. Duyệt pass ở trang hai cập nhật cả hai trang. Sau xác nhận Publish, tải lại vẫn chỉ đọc. Tài khoản admin không có nút lưu hay Publish. |

## Những gì test kiểm tra

[Test HTTP](../../../../apps/backend/internal/adapters/postgres/review_gate_route_integration_test.go) dùng các phiên tạm lưu ở PostgreSQL, CSRF hợp lệ và đồng hồ cố định sau hạn. [Dữ liệu thử](../../../../apps/backend/internal/adapters/postgres/review_gate_integration_test.go) mô phỏng bài AC và kết quả checker. Máy chủ lưu kết quả, chọn mẫu và ghi điểm theo luồng thật.

| Ca      | Quan sát                                                                                                                                                                                                                                                       |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1      | 11 pass cho 2 lượt bắt buộc. Thêm 1 violation có chứng cứ dòng 2 và 1 unsure do timeout thành 4 lượt. Phân trang 3 mục và đọc cả 13 mục cho cùng mẫu. [Test lấy mẫu](../../../../apps/backend/internal/review/sample_test.go) kiểm tra các biên và thứ tự đến. |
| H2      | Sau khi xử lý 3 lượt, chỉ còn 1 pass trong mẫu. Publish trả 409 `reviews-pending`. Tải lại không đổi quyết định. Lưu lượt cuối xong, SV vẫn nhận 404 `grade-not-found`.                                                                                        |
| H3      | Trên lab đủ điều kiện, SV nhận 403 `role-required`, TA khác lớp nhận 404 `resource-not-found`. Sau mỗi lần không có bản ghi công bố, điểm hay khoản trừ. TA đã mất quyền cũng bị từ chối khi gửi lại yêu cầu từng thành công.                                  |
| Publish | TA đúng lớp nhận 200. SV đọc được 7,00 với đúng một khoản trừ 3,00 và lý do TA xác nhận. Không có khoản trừ tự động cho unsure.                                                                                                                                |

## Chạy lại

Từ thư mục gốc của commit trên, dùng Go 1.27.5 và `POSTGRES_URL` trỏ đến PostgreSQL tạm dành riêng cho kiểm thử.

```sh
git rev-parse HEAD
(cd apps/backend && go test -race -count=1 -json ./internal/review ./internal/httpapi ./internal/adapters/postgres -run '^(TestReviewGateFromSampleToStudentGrade|TestPublishRechecksAssignmentBeforeCommitAndReplay|TestPublishMapsAuthorizationChangesDuringCommit|TestDirectPublishRefusesPendingReviewsAndUnassignedRoles|TestSampleFixedSeedCeilTenPercent|TestSampleCeilTenPercentBoundaries|TestSampleIsIndependentOfArrivalOrder|TestLabWideSeedSampleFinalizesAndReconciles|TestPublishBlocksReviewAndCommitsSnapshot|TestPublishBlocksUnfinishedFailedAndStaleWork|TestPublishFailureLeavesNoSnapshot|TestPublishReplaysExactlyAndServesOnlyTheOwnerGrade|TestPublishedResultFollowsCurrentSessionAndClass|TestPublishedLabRejectsFurtherDecisions|TestPublishedLabFreezesFindingsAndSampleMembership|TestConcurrentPublishKeysCreateOneSnapshot)$')
npm test -w @leetkob/web
```

Sau khi kiểm tra mã thoát, đủ 16 tên test và không có sự kiện fail hay skip, file JSON giữ SHA cùng các trường Time, Action, Package, Test và Elapsed của các sự kiện pass có tên. Thời điểm và thứ tự có thể khác nhau khi chạy lại.

**Giới hạn** · Đây là bằng chứng offline. Chưa triển khai bản này lên VM. [Kịch bản trực tiếp](../../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#f8) còn cần thực hiện trên phiên bản dùng để thi.
