---
title: "LeeTKOB PA5 · Tiến độ triển khai và nghiệm thu"
description: "Theo dõi 5 giai đoạn PA5, hạn nộp 23/12 và duy trì bản chấm đến 30/12/2026."
status: in-progress
priority: P1
effort: 32h
branch: feat/pa5-final-build
tags: [pa5, backend, frontend, operations]
created: 2026-12-13
updated: 2026-12-22
---

# LeeTKOB PA#5 · Tiến độ triển khai và nghiệm thu

**Cập nhật 22/12/2026.** Đã triển khai [`pa5` tại `7786b4d`](https://github.com/JakeConal/leetkob/tree/pa5), quay video và có kết quả tải trên bản này. Hạn nộp **22:00 ngày 23/12/2026**. Duy trì đúng bản chấm trong khoảng **24–30/12, đến 22:00 ngày 30/12/2026** theo giờ Việt Nam.

[Tra cứu 6 tiêu chí và bằng chứng](../../openspec/PA5.md) · [Thiết kế và quyết định phát hành](../../openspec/changes/complete-pa5-release-acceptance/design.md) · [Rubric và lịch đã điều chỉnh](../../docs/requirements/acceptance-matrix.md#pa5-published-rubric-and-release-acceptance) · [Checklist #94](https://github.com/JakeConal/leetkob/issues/94)

## Tiến độ theo giai đoạn

Trạng thái dưới đây phản ánh kết quả triển khai của nhóm. Các mục cần bổ sung bằng chứng trên đúng tag và việc bàn giao được tập hợp tại [giai đoạn 05](phase-05-release-and-evidence.md). Số giờ là ước tính ban đầu cho một người, tổng cộng 32 giờ.

| Giai đoạn                                                             | Dự kiến | Kết quả                                                                                                     | Mục trên #94      |
| --------------------------------------------------------------------- | ------: | ----------------------------------------------------------------------------------------------------------- | ----------------- |
| [01 · Máy, tài khoản và hợp đồng](phase-01-start.md)                  |   3 giờ | Đã kiểm tra HTTPS, phiên bản và 85 tài khoản.                                                               | 1.1–1.3, 6.2      |
| [02 · Công bố điểm và phúc khảo](phase-02-publish-and-appeals.md)     |   9 giờ | Đã ghi hình đủ sáu bước trên bản gắn tag.                                                                   | 2.1–2.4, 6.3      |
| [03 · Log, trace và cảnh báo](phase-03-realtime-and-observability.md) |   8 giờ | Đã tra cứu bài trong video và ghi nhận cảnh báo thật. SLO vẫn trượt khi tải cao.                            | 3.1–3.4           |
| [04 · Đo tải, phục hồi và sự cố](phase-04-load-and-recovery.md)       |   7 giờ | Có sáu lần chạy công khai, quy trình phục hồi và báo cáo sự cố.                                             | 3.5, 4.1–4.4, 5.1 |
| [05 · Phát hành và bàn giao](phase-05-release-and-evidence.md)        |   5 giờ | Đang theo dõi. Đã có báo cáo tự chấm và video. Còn xác nhận gói nộp, việc nộp và thời gian duy trì dịch vụ. | 5.2, 6.1–6.6      |

## Các mốc thực tế

- **13/12** · Hoàn thành bản cục bộ, đo tải trên Azure và gắn tag sau Run 4. Xem [kết quả các lần chạy](../../load/RESULT.md) để phân biệt SHA của từng lần đo với SHA phát hành.
- **15/12** · [Đối chiếu rubric và lịch mới](../../docs/evidence/pa5-acceptance/2026-12-15.md). Các mốc trong [nhật ký 13/12](../journals/2026-12-13-pa5-solo-plan.md) thuộc kế hoạch trước khi đổi hạn.
- **18/12** · Quay [video liên tục 5 phút 14 giây](../../PA5.md#6-walkthrough-recording-ai-log-and-self-assessment) với NVIDIA NIM.
- **21/12** · [Xác minh phiên bản, tài khoản và video](../../docs/evidence/pa5-acceptance/2026-12-21.md). Sau Run 5, nhóm chuyển worker sang DeepSeek và chạy Run 6 trên cùng bản ứng dụng.
- **22/12** · Đối chiếu kế hoạch với [bản đồ OpenSpec](../../openspec/PA5.md). Bản [tự chấm 94/100](../../SELF_ASSESSMENT_REPORT.md) ghi rõ các giới hạn còn lại.

## Lịch sử triển khai

[Bản kế hoạch ban đầu](https://github.com/JakeConal/leetkob/tree/f7ab6d4c86965ae44d0b6aad3db401dfd93a9888/plans/261213-0724-pa5-final-build) lưu lịch dự kiến, các bước kiểm tra và giả định ngày 13/12. Kết quả cục bộ dưới đây thuộc nhánh `feat/pa5-final-build` tại thời điểm đó. Xem riêng [các kiểm tra trên tag](../../docs/evidence/pa5-acceptance/2026-12-21.md#local-checks-on-the-tag) khi trích dẫn.

### Cập nhật mốc hoàn thiện local (13/12/2026)

- Đã hoàn thiện mã nguồn và tài liệu nội bộ trên nhánh `feat/pa5-final-build`: phúc khảo + chỉnh điểm có phiên bản (`004_appeals.sql`, `pa5-appeals*`, UI sinh viên/TA), telemetry + dashboard `/live/operations` + SLO bền vững (`005_telemetry.sql`, `006_operations.sql`, `pa5-operations*`), container đo tải `load/` không mount, bộ cấp tài khoản `cmd/provision-pa5`, endpoint `/version` gắn `LEETKOB_COMMIT`, post-mortem sự cố PA#4 (`docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md`), và nâng đồng bộ Go lên `1.27.5`.
- Rà soát và sửa các lỗi phát hiện qua kiểm thử: thứ tự ưu tiên lỗi phúc khảo trùng/hết hạn, deadlock xác minh tài khoản đồng thời (`onboarding.go`), timeout >60s dưới `-race` khi `ApplyPA5Directory` băm/xác minh tuần tự 85 mật khẩu Argon2id (tối ưu bằng 2 worker song song giữ mức RAM ≤128 MiB trong container 256 MiB, giảm từ 30,50s xuống 17,75s), và bổ sung chặn quyền ghi của `leetkob_worker` với hai bảng `operations_slo_*`.
- Kết quả kiểm thử local sạch: `npm run lint`, `npm run format:check`, `npm run typecheck` (31 routes OpenAPI), `npm run build`, `npm run security` (0 lỗ hổng, `govulncheck` sạch trên Go 1.27.5), `deploy/test_configure_nim.py` (7/7), container `leetkob-load` offline `--network none` (5/5), toàn bộ `npm test` (`go test -race ./...` với `GOFLAGS=-p=1` trên PostgreSQL sạch), toàn bộ 8 bộ Playwright browser (79/79), và `scripts/pa5-smoke.mjs` (đạt).
- Đo tải local 80 bài (`MODEL_OFF=1`, sandbox thật): 1 worker tuần tự mất `102,6s` (`p50 43,3s`, `p95 95,2s`); sau khi tách poller `judge`/`check` và chạy 2 worker trên máy rảnh giảm còn `28,99s` (`p50 15,28s`, `p95 24,34s`, `80/80 AC`, `0` trùng, `0` 5xx, queue drain `24,7s`/`25,0s`).

<!-- slug: pa5-final-build -->
