---
phase: 4
title: "Container 80 bài và post-mortem"
status: done
updated: 2026-12-22
priority: P1
effort: 7h
dependencies: [3]
---

# 04 · Hai bộ bằng chứng độc lập, mỗi bộ 20 điểm

[Kế hoạch PA#5](plan.md) · [OpenSpec về tải](../../openspec/specs/service-operations/spec.md#requirement-self-contained-eighty-student-burst) · [Phục hồi](../../openspec/specs/service-operations/spec.md#requirement-recoverable-fenced-processing) · [Báo cáo sự cố](../../openspec/specs/service-operations/spec.md#requirement-evidence-backed-incident-post-mortem)

**Đã có sáu lần chạy trên Azure và báo cáo sự cố.** [Bảng đối chiếu OpenSpec](../../openspec/PA5.md) liên kết dữ liệu gốc của Run 5 và Run 6. Lần chạy độc lập của giảng viên thuộc kỳ chấm.

## A. Container cho giảng viên chạy lại

- [x] [Image tự chứa](../../load/Dockerfile) dùng API qua mạng, không mount thư mục máy chủ, không có quyền DB và không nhận khóa model. [Lệnh chạy](../../PA5.md#4-load-test-80-submissions-at-once) chỉ cần URL và thông tin tài khoản chấm do người vận hành cấp riêng.
- [x] Mỗi lần chạy, [chương trình](../../load/run.mjs) tạo một lab, xác thực 80 sinh viên riêng và gửi 80 bài trong tối đa 10 giây. Khi gặp HTTP 429, chương trình giữ nguyên khóa của từng người khi gửi lại.
- [x] [Báo cáo](../../load/report.mjs) đối chiếu bài gửi với lịch sử lưu trên máy chủ, phân biệt lỗi từng lần thử với bài bị mất, đếm trùng và ghi p50/p95. Chương trình dành thời gian đối soát trong giới hạn 15 phút của rubric. [Các test ngoại tuyến](../../load/RESULT.md#offline-container-verification) kiểm tra cả khi còn việc ở thời điểm kết thúc.

### Kết quả theo phiên bản

| Lần chạy | Thay đổi và kết quả                                                                                                             | Bằng chứng                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1–2      | Tăng số luồng chấm đồng thời. Tổng thời gian giảm từ 391,4 xuống 364,9 giây. Ảnh dashboard ban đầu thuộc Run 2.                 | [So sánh số liệu](../../load/RESULT.md#earlier-runs-and-judge-concurrency-comparison)                                                 |
| 3–4      | Sau khi tách kết nối telemetry, cả hai lượt đều có đủ 80 trace. Run 4 giảm thời gian chờ judge nhưng checker kết thúc muộn hơn. | [Đo nút thắt và IOPS](../../load/RESULT.md#what-limited-throughput)                                                                   |
| 5        | Đủ 80 AC nhưng 9 lần gọi NIM đều timeout. Còn 71 việc ở checker khi chương trình dừng.                                          | [Kết quả và đổi nhà cung cấp](../../load/RESULT.md#run-5-on-azure)                                                                    |
| 6        | DeepSeek xử lý 80 lượt, hai hàng đợi đều hết việc. Hàng đợi judge vẫn giới hạn tốc độ.                                          | [Kết quả trên tag](../../load/RESULT.md#run-6-on-azure) · [Ảnh cùng lượt chạy](../../docs/evidence/pa5-azure/run6-dashboard-1623.png) |

### Phục hồi worker

[Quy trình phục hồi](../../deploy/RECOVERY.md) dùng lease mặc định 60 giây cho judge và 90 giây cho checker, gia hạn mỗi một phần ba chu kỳ. [Test phục hồi](../../apps/backend/internal/adapters/postgres/job_recovery_integration_test.go) kiểm tra quyền ghi của worker cũ và việc giữ nguyên thời điểm nhận bài. Khi hết lượt thử, lệnh `recover-job` tạo job mới cho bài cũ và vẫn giữ các điều kiện Publish.

## B. Một sự cố có thật

[Báo cáo ngày 01/12](../../docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md) phân tích lỗi HTTP 429 của CI PA#4. [Đối chiếu ngày 15/12](../../docs/evidence/pa5-acceptance/2026-12-15.md#original-incident-evidence-audit) kiểm tra dòng thời gian và bản sửa trong [PR #70](https://github.com/JakeConal/leetkob/pull/70). Lỗi timeout ở Run 5 được ghi riêng trong báo cáo tải.

| Phần       | Cần đối chiếu                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------- |
| Summary    | 2–3 câu nêu sự cố và cách phục hồi                                                                 |
| Impact     | Ai, bao nhiêu người hoặc bài, kéo dài bao lâu, có thời điểm nào sai điểm không                     |
| Timeline   | Từ tín hiệu đầu đến khôi phục, từng giờ có múi giờ và link log, alert, CI hoặc commit              |
| Detection  | Cách phát hiện, độ trễ, SLO hiện nay có bắt được không và vì sao                                   |
| Root cause | Cơ chế gây lỗi và bằng chứng xác nhận                                                              |
| Fix        | Link commit/PR sửa thật và kết quả kiểm tra lại                                                    |
| Follow-up  | Người phụ trách, trạng thái từng việc, ít nhất một việc hoàn tất có link và một cải tiến phát hiện |

**Nghiệm thu** Tính lại được kết quả tải từ dữ liệu đã lọc. Mỗi mốc trong sự cố truy được về bằng chứng gốc. Chỉ công bố trường được phép, kiểm tra ảnh và log trước khi đưa vào repo.
