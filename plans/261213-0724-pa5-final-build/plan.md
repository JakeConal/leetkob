---
title: "LeeTKOB PA5 · Kế hoạch cho một người"
description: "Lịch thực hiện 6 tiêu chí PA5, nộp ngày 16/12 và duy trì dịch vụ đến 23/12/2026."
status: in-progress
priority: P1
effort: 32h
branch: feat/pa5-final-build
tags: [pa5, backend, frontend, operations]
created: 2026-12-13
---

# LeeTKOB PA5 · Kế hoạch cho một người

**Hạn nộp 22h thứ Tư 16/12/2026, giờ Việt Nam.** Giữ đúng commit gắn tag **pa5** trên HTTPS đến **22h 23/12**. [Rubric chính thức](https://docs.google.com/document/d/1VrVA4Ksy6z22P6qB-91W0geb8LY9BIfDtw-LNU1vW8M/edit?usp=sharing) gồm 100 điểm, chiếm 3% môn học. Bản kế hoạch ngày 13/12 dựa trên main tại d495ad3. Đã hoàn thiện mã nguồn và kiểm thử local (5 commit `7f55c0a..401458a`), chờ duyệt mở PR/CI và triển khai Azure, chưa tự chấm.

## Lịch cho một người

Ước tính **32 giờ tập trung**, chưa tính chờ CI và phê duyệt. Lịch sát hạn, phụ thuộc vào việc tái sử dụng được máy chủ PA4, quyền model và luồng Publish. Các bước 02–04 chia thành các khối nhỏ làm lần lượt. Chuẩn bị script tải và hồ sơ từ đầu, nghiệm thu khi có đủ dữ liệu.

| Ngày     |       Giờ | Phân bổ và kết quả cuối ngày                                                                                                                                                        |
| -------- | --------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 13/12    |         6 | 3h kiểm tra máy, tài khoản, hợp đồng và smoke test. 1h khung container tải, 2h test và dữ liệu phúc khảo. Ghi vướng mắc hạ tầng ngay hôm nay.                                       |
| 14/12    |        10 | 7h hoàn thành luồng phúc khảo và kiểm tra polling, 3h nối trace API → worker. Chạy thử sáu bước và mở PR để phát hiện lỗi CI sớm.                                                   |
| 15/12    |        10 | 5h dashboard, chi phí, SLO và cảnh báo thật. 5h chạy tải public, xác định nút thắt, sửa, đo lại và viết post-mortem. Chạy đủ kiểm tra trên bản ứng viên ngay tối 15/12.             |
| 16/12    |         6 | 1h đối soát tải và sự cố, 5h chốt phát hành và hồ sơ. Mục tiêu trước 12h có mã cuối, trước 16h có tag và đúng bản HTTPS, trước 19h xong video, zip và tự chấm. Dự phòng 3h tới hạn. |
| 17–23/12 | Ngoài 32h | Theo dõi HTTPS, SHA, worker, model, quyền đọc dashboard, dung lượng và lần chạy lại của giảng viên.                                                                                 |

## Phases

| #   | Phase                                                                         | Status                      |
| --- | ----------------------------------------------------------------------------- | --------------------------- |
| 1   | [Máy, tài khoản, hợp đồng · 3h](./phase-01-start.md)                          | In Progress (local xong)    |
| 2   | [Phúc khảo và kịch bản sáu bước · 9h](./phase-02-publish-and-appeals.md)      | In Progress (local xong)    |
| 3   | [Log, trace, dashboard và SLO · 8h](./phase-03-realtime-and-observability.md) | In Progress (local xong)    |
| 4   | [Đo tải và post-mortem · 7h](./phase-04-load-and-recovery.md)                 | In Progress (còn đo public) |
| 5   | [Tag, video, báo cáo và zip · 5h](./phase-05-release-and-evidence.md)         | In Progress (chờ deploy)    |

## Đối chiếu 100 điểm

| Mục                           | Điểm tối đa | Điều người chấm phải tự kiểm chứng được                                                                                           | Bằng chứng                                                          |
| ----------------------------- | ----------: | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1. Public deployment          |          10 | HTTPS hoạt động cả hai lần, hiển thị SHA đúng pa5, đủ tài khoản, cấu hình và rollback                                             | PA5.md, ACCESS.md riêng                                             |
| 2. Publish, appeals, realtime |          20 | Sáu bước với C++ của người chấm, tự cập nhật queued → kết quả, từ chối khiếu nại sớm và sai chủ, có lý do, lịch sử, điểm cập nhật | FAQ, contract test, video liên tục ≤10 phút sau tag                 |
| 3. Logs, metrics, traces      |          20 | Tra một ID mới qua queue đến verdict, đủ dashboard, model và chi phí, cảnh báo SLO từng kích hoạt khớp log                        | Link chỉ đọc, PA5.md, alert history                                 |
| 4. Load                       |          20 | Container không mount, 80 SV khác nhau cùng lab gửi trong ≤10 giây, 80 kết quả trong 15 phút, 0 trùng, 0 lỗi 5xx                  | load/Dockerfile, load/RESULT.md, ảnh dashboard, commit sửa nút thắt |
| 5. Post-mortem                |          20 | Một sự cố đã xảy ra với đủ bảy phần, từng mốc có bằng chứng, có bản sửa và cải tiến phát hiện                                     | docs/postmortem/YYYY-MM-DD-slug.md                                  |
| 6. AI-LOG                     |          10 | Bốn phần việc, Changed / Rejected cụ thể, sai sót AI được kiểm tra, model và chi phí thực một lab                                 | AI-LOG.md và metric liên quan                                       |

## Quyết định kỹ thuật và rủi ro

- [README](../../README.md) và [Compose](../../compose.yaml) xác nhận bản sản phẩm dùng Go, PostgreSQL và Next.js /live. Giữ ứng dụng PA2, review và Publish của PA4. [Polling 2 giây](../../apps/web/components/live/submission-screen.tsx) có thể đáp ứng rubric nếu chứng minh được cập nhật không reload. Chỉ xem xét SSE nếu kiểm thử cho thấy cần.
- [FAQ-08, 12, 13, 14](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md) yêu cầu ẩn checker trước Publish, mỗi khoản trừ chỉ phúc khảo một lần trong 7 ngày. Dùng hai khoản khác nhau để thử bác và chấp nhận. [Grade](../../apps/backend/internal/adapters/postgres/publication.go) hiện đọc toàn bộ khoản trừ gốc nên cần kiểm tra lại sau khi gỡ.
- Rủi ro chính là tốc độ worker và thiếu dữ liệu chi phí theo lab. Nếu bài mẫu chậm, đo riêng judge và checker ngay. Nếu chậm lịch, giữ polling, dùng dashboard chỉ đọc tối giản đủ chỉ số và tận dụng sự cố CI có bằng chứng. Không giảm sandbox, bỏ model khi đo chính thức hoặc bỏ required check.
- [AGENTS.md](../../AGENTS.md) yêu cầu xin phép trước thay đổi API tài liệu hóa, dependency runtime, chi phí model, triển khai ngoài máy hoặc migration phá hủy. Người dùng đã đồng ý bổ sung API phúc khảo, observability và thay đổi database tương ứng. Các thay đổi ngoài phạm vi này vẫn theo quy định repo. Không tự gửi bài.
- **Gói nộp** gồm repo có .git, tag đã push, PA5.md, ACCESS.md chỉ trong zip, SELF_ASSESSMENT_REPORT.md, AI-LOG.md, load/ và post-mortem. Tổng tự chấm khớp tên zip theo MSSV đã đăng ký. Trễ đến 2 giờ mất 20%, trên 2 đến 24 giờ mất 50%, quá 24 giờ không được nhận.

## Validation Log

Ngày 13/12 người dùng xác nhận một người thực hiện và cung cấp link chia sẻ đọc được. Đã đối chiếu 6 tiêu chí cùng phần nộp bài. Bản này thay thế ước tính sơ bộ 30h. Điểm và thời gian chạy thực phải lấy từ bản triển khai. Định nghĩa SLO, công cụ quan sát và lịch theo giờ là đề xuất.

Người dùng xác nhận Azure PA4 đủ credit đến 23/12. Người dùng xác nhận giữ NVIDIA NIM và model MiniMax của PA4. Chỉ thực hiện và kiểm thử local, chưa triển khai lên Azure. Cần kiểm tra riêng quota và giá NIM trước đợt chạy thật. Chưa được phép phát sinh chi phí model hoặc deploy ra ngoài.

### Cập nhật mốc hoàn thiện local (13/12/2026)

- Đã hoàn thiện mã nguồn và tài liệu nội bộ trên nhánh `feat/pa5-final-build`: phúc khảo + chỉnh điểm có phiên bản (`004_appeals.sql`, `pa5-appeals*`, UI sinh viên/TA), telemetry + dashboard `/live/operations` + SLO bền vững (`005_telemetry.sql`, `006_operations.sql`, `pa5-operations*`), container đo tải `load/` không mount, bộ cấp tài khoản `cmd/provision-pa5`, endpoint `/version` gắn `LEETKOB_COMMIT`, post-mortem sự cố PA#4 (`docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md`), và nâng đồng bộ Go lên `1.27.5`.
- Rà soát và sửa các lỗi phát hiện qua kiểm thử: thứ tự ưu tiên lỗi phúc khảo trùng/hết hạn, deadlock xác minh tài khoản đồng thời (`onboarding.go`), timeout >60s dưới `-race` khi `ApplyPA5Directory` băm/xác minh tuần tự 85 mật khẩu Argon2id (tối ưu bằng 2 worker song song giữ mức RAM ≤128 MiB trong container 256 MiB, giảm từ 30,50s xuống 17,75s), và bổ sung chặn quyền ghi của `leetkob_worker` với hai bảng `operations_slo_*`.
- Kết quả kiểm thử local sạch: `npm run lint`, `npm run format:check`, `npm run typecheck` (31 routes OpenAPI), `npm run build`, `npm run security` (0 lỗ hổng, `govulncheck` sạch trên Go 1.27.5), `deploy/test_configure_nim.py` (7/7), container `leetkob-load` offline `--network none` (5/5), toàn bộ `npm test` (`go test -race ./...` với `GOFLAGS=-p=1` trên PostgreSQL sạch), toàn bộ 8 bộ Playwright browser (79/79), và `scripts/pa5-smoke.mjs` (đạt).
- Đo tải local 80 bài (`MODEL_OFF=1`, sandbox thật): 1 worker tuần tự mất `102,6s` (`p50 43,3s`, `p95 95,2s`); sau khi tách poller `judge`/`check` và chạy 2 worker trên máy rảnh giảm còn `28,99s` (`p50 15,28s`, `p95 24,34s`, `80/80 AC`, `0` trùng, `0` 5xx, queue drain `24,7s`/`25,0s`).
- Phần còn chờ người dùng duyệt để sang giai đoạn phát hành: cấu hình Azure + deploy lên HTTPS, chạy tải public 80 bài với NVIDIA NIM thật + ghi `load/RESULT.md` và chi phí thực, hoàn thiện `PA5.md` + `SELF_ASSESSMENT_REPORT.md` + `AI-LOG.md` (phần production), mở PR/CI, gắn tag `pa5`, quay video và đóng gói zip kèm `ACCESS.md`.

<!-- slug: pa5-final-build -->
