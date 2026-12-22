---
phase: 2
title: "Trình bày quy trình dùng AI"
status: in-progress
dependencies: []
---

# 02 · Bốn phút trình bày từ repository

[Kế hoạch](plan.md) · [Đối chiếu 14 dòng W](../../openspec/PA6.md) · [Đặc tả](../../openspec/changes/complete-pa6-final-demo/specs/llm-workflow/spec.md)

Đóng trợ lý. Mở sẵn diff, file, CI và log theo đúng commit. Các mốc dưới đây là thời lượng tập, giám khảo có thể ngắt để hỏi hoặc chọn một thay đổi khác.

| Thời gian      | Mở gì                                                                                                                                                                                                                               | Điều cần giải thích                                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–1:35 · W1 | [Đo worker](../../docs/evidence/pa5-local/phase1.md), diff, [CI](https://github.com/JakeConal/leetkob/actions/runs/49122841870), [AI-LOG](../../AI-LOG.md#2026-12-13---pa5-worker-optimization-azure-run-4-and-release-preparation) | Mục tiêu, giới hạn giao việc, vì sao bỏ chính sách ưu tiên quá sớm và thay bằng ngưỡng tuổi job. Phân biệt số đo local và Azure. |
| 1:35–2:40 · W2 | Test của SHA demo, [PR #93](https://github.com/JakeConal/leetkob/pull/93), [bảo vệ dữ liệu gốc](../../scripts/evaluation/sources.mjs)                                                                                               | Chỉ ra check nào phát hiện lỗi, bản sửa và cách kiểm tra các file test, label, contract không bị sửa để qua kiểm tra.            |
| 2:40–3:20 · W3 | [Quy tắc dự án](../../AGENTS.md), lịch sử và ví dụ áp dụng sau đó                                                                                                                                                                   | Phân biệt sự cố, commit bổ sung quy tắc, lần quy tắc ngăn lỗi tái diễn.                                                          |
| 3:20–4:00 · W4 | [D11–D13](../../AI-LOG.md#d11--changed-add-the-product-owner-deadline-gate), bằng chứng người duyệt và việc tự làm                                                                                                                  | Ai đã giữ quyền quyết định, vì sao bác một phương án và việc nào thực sự không dùng AI.                                          |

## Lệnh tra cứu từ gốc repo

```sh
git log -1 --format='%h %p %s' b8d19ea
git diff 89fce5e b8d19ea -- apps/backend/internal/adapters/postgres/jobs.go
git show b8d19ea -- apps/backend/internal/adapters/postgres/judge_priority_integration_test.go
git diff --name-status 4d1993c abcce8e
git show abcce8e -- .sonarcloud.properties
git log --oneline -- AGENTS.md
git show e531e07 -- AGENTS.md
git log --oneline 8a13df1..3d2d131
```

## Khoảng trống cần xử lý trước khi tự chấm

- **W1.1–W1.2** · Đối chiếu brief thật, giới hạn file, test được bảo vệ, tiêu chí hoàn thành và commit trước khi giao. Nếu không có, chọn thay đổi khác có lịch sử tốt hơn hoặc ghi đúng phần thiếu. Không viết lại prompt rồi gắn ngày cũ.
- **W2.2–W2.3** · SonarCloud đổi từ đỏ sang xanh sau thay đổi phân loại file test. Cần chỉ rõ AI góp phần gây lỗi ra sao. [PR #2](../../PA2.md) là bài kiểm tra cố ý và chỉ minh họa bảo vệ contract. Đối chiếu diff thực thay vì chỉ đọc nội quy.
- **W3.2–W3.3** · Chứng minh thứ tự sự cố, sửa hướng dẫn, lần áp dụng sau đó. Tìm hồ sơ thật nếu `e531e07` chỉ ghi bổ sung quy tắc theo rubric.
- **W4.2–W4.3** · Xác nhận người duyệt bằng bằng chứng có thể trình bày. Chỉ thành viên trực tiếp làm mới xác nhận việc `Tool: none` và lý do. Không dùng tác vụ do AI lập tài liệu này làm ví dụ.
