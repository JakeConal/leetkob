---
phase: 5
title: "Phát hành pa5, video và gói nộp"
status: in-progress
updated: 2026-12-22
priority: P1
effort: 5h
dependencies: [2, 4]
---

# 05 · Chốt phiên bản và gói nộp

[Kế hoạch PA#5](plan.md) · [OpenSpec về phát hành](../../openspec/specs/quality-gate/spec.md#requirement-pa5-public-release-identity-and-availability) · [Bằng chứng theo tiêu chí](../../openspec/PA5.md) · [Checklist #94](https://github.com/JakeConal/leetkob/issues/94)

**Đang theo dõi đến hết kỳ chấm.** Hạn nộp **22:00 ngày 23/12/2026**. Giữ nguyên bản `pa5` trên HTTPS từ ngày 24/12 đến **22:00 ngày 30/12/2026** (UTC+7).

## Đã có bằng chứng

| Mục           | Kết quả và nơi kiểm tra                                                                                                                                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bản phát hành | [Kiểm tra ngày 21/12](../../docs/evidence/pa5-acceptance/2026-12-21.md#public-deployment) xác nhận `/version` khớp `git rev-parse 'pa5^{commit}'` và 85 phiên đăng nhập thành công. Giữ tag `7786b4d`.                                               |
| Video         | [Bản quay ngày 18/12](../../PA5.md#6-walkthrough-recording-ai-log-and-self-assessment) dài 5 phút 14 giây, sau ngày gắn tag 13/12. [Đã kiểm tra phát lại khi đăng xuất](../../docs/evidence/pa5-acceptance/2026-12-21.md#video-and-observer-lookup). |
| Vận hành      | [PA5.md](../../PA5.md) có URL, cấu hình, FAQ, các bước demo, dashboard, SLO, lệnh tải và báo cáo sự cố. [Rollback](../../PA5.md#backup-recovery-and-rollback) tách khôi phục image ứng dụng và cấu hình nhà cung cấp model.                          |
| Báo cáo       | [Tự chấm 94/100](../../SELF_ASSESSMENT_REPORT.md) gồm sáu tiêu chí và giới hạn. [AI-LOG.md](../../AI-LOG.md#2026-12-21---pa5-load-reruns-on-the-tag-and-deepseek-provider-switch) ghi lỗi quyền đọc file, đổi model và chi phí đo được.              |

## Còn cần xác nhận

| Phạm vi                | Bằng chứng còn thiếu hoặc cần theo dõi                                                                                                                                                                                                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kiểm thử trên đúng SHA | Xem [phạm vi kiểm tra trong OpenSpec](../../openspec/PA5.md) cho các mục 2.4, 3.1–3.2 và 6.1. Khi đối chiếu CI, ghi SHA và phạm vi thực thi. Job bị bỏ qua không được tính là đạt.                                                                                                                          |
| Gói riêng · 6.5        | Người đóng gói kiểm tra `23120045-23120124-23120175_94.zip` sau giải nén. Cần có `.git`, tag, `PA5.md`, `SELF_ASSESSMENT_REPORT.md`, `AI-LOG.md`, `load/`, post-mortem và `ACCESS.md` riêng. Kiểm tra lại quyền đọc của user trong container sau [lỗi đóng gói Run 5](../../load/RESULT.md#run-5-on-azure). |
| Nộp bài                | Một thành viên nộp một lần bằng tài khoản sinh viên. Chưa có bằng chứng xác nhận nộp trong repo. Không ghi thông tin đăng nhập vào Git, ảnh, video hay log.                                                                                                                                                 |
| Duy trì · 6.6          | Theo dõi HTTPS, SHA, quyền observer, dung lượng và quota đến hết kỳ chấm. Khi có gián đoạn, ghi thời gian và kết quả [phục hồi](../../deploy/RECOVERY.md). Hai lần truy cập của giảng viên và lần chạy tải lại vẫn chưa có kết quả.                                                                         |

[Quy định đóng gói, nộp trễ và phương án dự phòng](../../docs/requirements/acceptance-matrix.md#pa5-published-rubric-and-release-acceptance) áp dụng cho PA#5. Chỉ dùng `ACCESS.md` trong gói riêng. Có thể kiểm tra bằng `git check-ignore ACCESS.md` và `git ls-files -- ACCESS.md` mà không đọc nội dung. Lệnh đầu cần in tên file, lệnh sau phải không có kết quả.

## Cách kiểm tra lại bản phát hành

Dùng bản sao sạch của tag, Go 1.27.5, PostgreSQL dùng riêng cho test và môi trường Linux hỗ trợ sandbox. Giữ `MODEL_OFF=1` khi kiểm tra cục bộ. Không thay đổi tag, cấu hình CI hay quyền bảo vệ nhánh. Xem [kết quả đã lưu ngày 21/12](../../docs/evidence/pa5-acceptance/2026-12-21.md#local-checks-on-the-tag).

```sh
npm ci --ignore-scripts
(cd apps/backend && go mod download)
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
npm run security
```
