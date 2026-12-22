# PA#5 · Bản đồ yêu cầu và bằng chứng

Cập nhật ngày **22/12/2026**. Nhóm tự chấm [94/100](../SELF_ASSESSMENT_REPORT.md). Điểm chính thức phụ thuộc vào hai lần truy cập và lần chạy tải độc lập của giảng viên. Hạn nộp **22:00 ngày 23/12**, giữ nguyên bản chấm trên HTTPS đến **22:00 ngày 30/12/2026** (UTC+7).

- **Bản chạy** · [`pa5` ở `7786b4d`](https://github.com/JakeConal/leetkob/tree/pa5). [Kiểm tra ngày 21/12](../docs/evidence/pa5-acceptance/2026-12-21.md) ghi nhận `/version` trùng tag. Các liên kết mã nguồn dưới đây mở bản đang xem trong repo. Để trích đúng mã đã chạy, dùng `git show pa5:<đường-dẫn-từ-gốc-repo>`.
- **Hồ sơ** · [Rubric và quy tắc chấm](../docs/requirements/acceptance-matrix.md#pa5-published-rubric-and-release-acceptance) · [Hướng dẫn vận hành](../PA5.md) · [Video 5 phút 14 giây](https://youtu.be/JFJ8ssHpuXg) · [Thiết kế OpenSpec](changes/complete-pa5-release-acceptance/design.md).
- **Theo dõi công việc** · [Issue #94](https://github.com/JakeConal/leetkob/issues/94) giữ checklist chính. Ngày 22/12 có 12/24 mục được đánh dấu. Một số bằng chứng ngày 21/12 đã có trong repo nhưng ô tương ứng trên issue vẫn mở. Các mã bên dưới giúp tra cứu, không dùng để suy ra phần trăm hoàn thành hay điểm số.

## Kế hoạch triển khai

[Tiến độ 5 giai đoạn](../plans/261213-0724-pa5-final-build/plan.md) cho biết thứ tự thực hiện và các việc còn mở. Chọn giai đoạn theo nội dung cần tra cứu.

[01 · Hạ tầng và tài khoản](../plans/261213-0724-pa5-final-build/phase-01-start.md) · [02 · Publish và phúc khảo](../plans/261213-0724-pa5-final-build/phase-02-publish-and-appeals.md) · [03 · Quan sát hệ thống](../plans/261213-0724-pa5-final-build/phase-03-realtime-and-observability.md) · [04 · Đo tải và sự cố](../plans/261213-0724-pa5-final-build/phase-04-load-and-recovery.md) · [05 · Bàn giao](../plans/261213-0724-pa5-final-build/phase-05-release-and-evidence.md)

## Sáu tiêu chí

| Tiêu chí | Tự chấm | Yêu cầu và mục trên #94 | Bằng chứng để trích dẫn |
| --- | ---: | --- | --- |
| 1. Triển khai | 9/10 | [Bản phát hành](specs/quality-gate/spec.md#requirement-pa5-public-release-identity-and-availability) · 1.1–1.3, 6.1–6.2, 6.6 | [Kiểm tra HTTPS, SHA và 85 phiên đăng nhập](../docs/evidence/pa5-acceptance/2026-12-21.md#public-deployment) gồm 2 TA, 82 sinh viên và 1 observer. [Khôi phục ứng dụng và cấu hình model](../PA5.md#backup-recovery-and-rollback). |
| 2. Công bố điểm và phúc khảo | 18/20 | [Publish](specs/lab-publishing/spec.md#requirement-production-publication-remains-isolated-from-compatibility-data) · [Điểm và phúc khảo](specs/grading-and-appeals/spec.md) · 2.1–2.4, 6.3 | [Sáu bước kèm mốc video](../PA5.md#6-walkthrough-recording-ai-log-and-self-assessment). Trước Publish và khi dùng khoản trừ của bạn khác, API trả 404. TA bác C1, chấp nhận C2, điểm tăng từ 3 lên 7 ở phiên bản 2. FAQ-14 không cho mở lại phúc khảo. |
| 3. Quan sát hệ thống | 19/20 | [Quyền, log, trace, dashboard và SLO](specs/service-operations/spec.md) · 3.1–3.5 | [Tra cứu lúc 04:24](https://youtu.be/JFJ8ssHpuXg?t=264s) · [13 span và 13 bản ghi log](../docs/evidence/pa5-acceptance/2026-12-21.md#video-and-observer-lookup) · [Log cảnh báo #1 và #3](../docs/evidence/pa5-azure/slo-alert-logs.jsonl). |
| 4. Tải 80 sinh viên | 19/20 | [Kịch bản tải](specs/service-operations/spec.md#requirement-self-contained-eighty-student-burst) · 4.1–4.4 | [Lệnh chạy](../PA5.md#4-load-test-80-submissions-at-once) · [So sánh 6 lần chạy](../load/RESULT.md) · [Ảnh dashboard Run 6](../docs/evidence/pa5-azure/run6-dashboard-1623.png). Hàng đợi judge là nút thắt đầu tiên. |
| 5. Phân tích sự cố | 19/20 | [Yêu cầu báo cáo](specs/service-operations/spec.md#requirement-evidence-backed-incident-post-mortem) · 5.1 | [CI ngày 01/12](../docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md) lỗi 57 phút 38 giây vì HTTP 429, không ghi điểm sinh viên. [PR #70](https://github.com/JakeConal/leetkob/pull/70) giãn cách các lần gọi và áp dụng thời gian chờ chung. Hai lần chạy sau đều phát hiện 37/37 vi phạm. |
| 6. Quyết định khi dùng AI | 10/10 | [Nhật ký và chi phí](specs/quality-gate/spec.md#requirement-pa5-assistant-decisions-and-measured-model-cost) · 5.2 | [AI-LOG ngày 13–21/12](../AI-LOG.md#2026-12-13---pa5-local-implementation-review-and-offlinelocal-verification) · [Thử nghiệm ưu tiên judge](../docs/evidence/pa5-local/phase1.md) · [Lỗi quyền đọc file trong container](../load/RESULT.md#run-5-on-azure) · [Chi phí Run 6](../load/RESULT.md#run-6-on-azure). |

## Các mốc triển khai trong Git

| Thay đổi | Commit và phạm vi |
| --- | --- |
| Chức năng PA#5 | `6e234ec` thêm phúc khảo, telemetry, dashboard và endpoint phiên bản. `005402a` thêm công cụ tạo tài khoản, container chạy tải và smoke test. |
| Phục hồi và hiệu năng | `ac39440` gia hạn lease và phục hồi job. `ba11d28` chặn ghi muộn và tách kết nối telemetry. `b8d19ea` giảm chi phí Docker và ưu tiên bài chờ lâu. [Run 3 và Run 4](../load/RESULT.md#run-4-on-azure) ghi kết quả trước và sau. |
| Sau khi gắn tag | `70b0b0c` cập nhật video và kiểm tra bản phát hành. `26f71f2` ghi nhận Run 5–6 và thay đổi công cụ cấu hình. `bbdf1d6` sửa mốc thời gian và hướng dẫn rollback. |

Dùng `git show --stat <commit>` để xem danh sách file. Dùng `git diff pa5..HEAD -- apps/backend apps/web` để tách thay đổi ứng dụng sau khi gắn tag.

## Từ thao tác đến mã nguồn và test

| Thao tác | Đường đi trong mã | Cách kiểm tra |
| --- | --- | --- |
| Theo dõi bài nộp | [Trang bài nộp](../apps/web/components/live/submission-screen.tsx) dùng [chu kỳ polling 2 giây](../apps/web/lib/live/submission-polling.ts) và [lọc dữ liệu](../apps/web/lib/live/view-rules.ts). | [Video 00:52](https://youtu.be/JFJ8ssHpuXg?t=52s) và [smoke test](../scripts/pa5-smoke.mjs). Trạng thái tự đổi, điểm và khoản trừ vẫn ẩn trước Publish. |
| TA Publish | [Kiểm tra phiên và quyền](../apps/backend/internal/httpapi/publication.go) → [điều kiện sẵn sàng](../apps/backend/internal/adapters/postgres/publication_readiness.go) → [giao dịch ghi điểm](../apps/backend/internal/adapters/postgres/publication.go). | [Kiểm tra trực tiếp qua API](../apps/backend/internal/adapters/postgres/publication_route_integration_test.go), [hai khóa đồng thời và replay](../apps/backend/internal/adapters/postgres/publication_http_integration_test.go), [rollback](../apps/backend/internal/adapters/postgres/publication_rollback_integration_test.go). |
| Sinh viên phúc khảo và TA xử lý | [Hợp đồng](../docs/contract/pa5-appeals.md) → [quyền, khóa và quyết định](../apps/backend/internal/adapters/postgres/appeals.go) → [tính lại điểm](../apps/backend/internal/publication/appeal.go). | [Test HTTP](../apps/backend/internal/adapters/postgres/appeals_http_integration_test.go) kiểm tra chủ sở hữu và hạn 7 ngày. [Test ghi đồng thời và rollback](../apps/backend/internal/adapters/postgres/appeals_integration_test.go) kiểm tra lịch sử điểm. |
| Observer tra bài | [Quyền chỉ đọc](../apps/backend/internal/httpapi/operations.go) → [truy vấn số liệu](../apps/backend/internal/adapters/postgres/operations.go) → [dashboard](../apps/web/components/live/operations-dashboard.tsx). | [Test quyền](../apps/backend/internal/httpapi/operations_test.go) · [trace qua hai hàng đợi](../apps/backend/internal/adapters/postgres/telemetry_integration_test.go) · [đơn vị và mẫu số](../docs/contract/pa5-operations.md#metrics). |
| Phát hiện trễ và phục hồi worker | [Cửa sổ SLO](../apps/backend/internal/operations/slo.go) → [lưu cảnh báo](../apps/backend/internal/adapters/postgres/operations_slo.go). [Quy trình phục hồi](../deploy/RECOVERY.md) giữ thời gian nhận bài ban đầu. | [Lịch sử cảnh báo](../apps/backend/internal/adapters/postgres/operations_integration_test.go) · [hết hạn lease và requeue](../apps/backend/internal/adapters/postgres/job_recovery_integration_test.go) · [từ chối worker cũ](../apps/backend/internal/adapters/postgres/lease_telemetry_integration_test.go). |
| Chạy tải | [Dockerfile](../load/Dockerfile) → [gửi bài và đối soát](../load/run.mjs) → [tổng hợp kết quả](../load/report.mjs). | [Test ngoại tuyến](../load/load.test.mjs) kiểm tra chương trình chạy tải. Dùng JSON bên dưới khi trích kết quả đo thật. |

## Cùng tag, khác cấu hình model

Video ngày 18/12 dùng NVIDIA NIM. Ngày 21/12 nhóm đổi cấu hình worker sau Run 5, giữ nguyên SHA ứng dụng. [Commit 26f71f2](https://github.com/JakeConal/leetkob/commit/26f71f2f0096c7ee1afacd4096e3ae34fb751318) lưu thay đổi công cụ cấu hình và bằng chứng. Mỗi lần chạy dùng một lab riêng với 80 sinh viên. Không có bài trùng hay HTTP 5xx.

| Kết quả ngày 21/12 (UTC) | [Run 5 · NIM](../docs/evidence/pa5-azure/7786b4d-run5-load-result.json) | [Run 6 · DeepSeek](../docs/evidence/pa5-azure/7786b4d-run6-load-result.json) |
| --- | --- | --- |
| Bắt đầu, thời gian từ lần gửi đầu đến lần gửi cuối | 15:43:35 · 20 ms | 16:19:56 · 17 ms |
| Kết quả judge, p50 / p95 từ lúc gửi đến khi thấy kết quả | 80 AC · 145,188 / 275,944 giây | 80 AC · 173,097 / 330,798 giây |
| Checker và model | 9/9 lần gọi timeout, còn 71 việc khi dừng | 80/80 lần gọi thành công, cả hai hàng đợi đã hết việc |
| Trạng thái chương trình chạy tải | `failed` sau 870,116 giây | `passed` sau 353,051 giây |
| Chi phí ghi vào hạn mức 0,25 USD/lab | 0 USD, 9 lần gọi thiếu dữ liệu chi phí | 0,069132 USD theo sổ theo dõi hạn mức |

**Ba mốc cần phân biệt.** Rubric cho 15 phút để nhận kết quả judge. Chương trình tự dừng sau 14,5 phút và còn kiểm tra checker cùng các khoản giữ chỗ. [SLO](../docs/contract/pa5-operations.md#judge-result-slo) yêu cầu ít nhất 76/80 kết quả được lưu trong 60 giây. Cảnh báo #63 mở lúc 15:45 UTC ở Run 5 (16/80), vẫn mở khi Run 6 ghi nhận 14/80. SLO này chỉ đo thời gian chấm của judge. Xem [ảnh lúc 15:56](../docs/evidence/pa5-azure/run5-dashboard-1556.png) và [sau khi đổi model](../docs/evidence/pa5-azure/deepseek-switch-1618.png) để đối chiếu hàng đợi checker.

## Phạm vi đã kiểm tra và phần còn thiếu

- **Bản phát hành.** [Đối chiếu ngày 15/12](../docs/evidence/pa5-acceptance/2026-12-15.md#sources-and-revision-identity) giải thích vì sao các sửa lỗi `6afbd45` và `dce5534` không thuộc tag. [Kết quả ngày 21/12](../docs/evidence/pa5-acceptance/2026-12-21.md#local-checks-on-the-tag) ghi nhận 6 lệnh kiểm tra gốc, 30 test Go, 42 test trình duyệt dùng API mô phỏng và 5 test container ngoại tuyến. Không dùng kết quả này để xác nhận một lần chạy CI với model thật hay toàn bộ luồng UI trên backend thật.
- **Bằng chứng còn thiếu trên đúng tag.** Với #94 mục 2.4, 3.1–3.2 và 6.1, báo cáo tổng hợp chưa chỉ rõ lần chạy smoke đầy đủ trên hệ thống cục bộ, ca allowlist rỗng, từng test tranh chấp kết nối và kết quả CI sandbox tương ứng. Khi có bằng chứng, ghi SHA, lệnh hoặc đường dẫn CI, kết quả và số test bị bỏ qua.
- **Giới hạn vận hành.** Chưa có video dùng DeepSeek. [Cảnh báo riêng về lỗi model và tỷ lệ unsure](../docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md#follow-up) đang ở mức đề xuất. [Run 4](../load/RESULT.md#run-4-on-azure) trên `b8d19ea` có dữ liệu 80 trace, không dùng số đó để mô tả Run 6.
- **Bàn giao.** Mục 6.4–6.6 dùng [báo cáo tự chấm](../SELF_ASSESSMENT_REPORT.md) và [quy định đóng gói](../docs/requirements/acceptance-matrix.md#pa5-published-rubric-and-release-acceptance). Tên dự kiến là `23120045-23120124-23120175_94.zip`. Người đóng gói cần xác nhận riêng nội dung ZIP, gồm `.git` và `ACCESS.md` ngoài Git. Chưa xác nhận việc nộp bài hay duy trì liên tục đến hết kỳ chấm.
