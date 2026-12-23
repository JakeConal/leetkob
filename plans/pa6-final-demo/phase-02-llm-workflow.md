---
phase: 2
title: "Trình bày quy trình dùng AI"
status: in-progress
dependencies: []
---

# 02 · Bốn phút trình bày từ repository

[Kế hoạch](plan.md) · [Đối chiếu 14 dòng W](../../openspec/PA6.md) · [Đặc tả](../../openspec/changes/complete-pa6-final-demo/specs/llm-workflow/spec.md)

Đóng trợ lý. Mở sẵn diff, file, CI và log theo đúng commit. Các mốc dưới đây là thời lượng tập, giám khảo có thể ngắt để hỏi hoặc chọn một thay đổi khác.

| Thời gian      | Mở gì                                                                                                                                                                                               | Điều cần giải thích                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 0:00–1:35 · W1 | [W1](../../docs/evidence/pa6-workflow/w1/README.md), [bản sửa](https://github.com/JakeConal/leetkob/commit/c7b226fcfeb1dd30c73f10945a874c658cdb2b36), [Changed](../../AI-LOG.md#2026-12-23--pa6-w1) | Từ một ca trừ oan đến yêu cầu sửa, diff, lần chấm lại và quyết định của người giao việc.                              |
| 1:35–2:40 · W2 | Test của SHA demo, [PR #93](https://github.com/JakeConal/leetkob/pull/93), [bảo vệ dữ liệu gốc](../../scripts/evaluation/sources.mjs)                                                               | Chỉ ra check nào phát hiện lỗi, bản sửa và cách kiểm tra các file test, label, contract không bị sửa để qua kiểm tra. |
| 2:40–3:20 · W3 | [Quy tắc dự án](../../AGENTS.md), lịch sử và ví dụ áp dụng sau đó                                                                                                                                   | Phân biệt sự cố, commit bổ sung quy tắc, lần quy tắc ngăn lỗi tái diễn.                                               |
| 3:20–4:00 · W4 | [D11–D13](../../AI-LOG.md#d11--changed-add-the-product-owner-deadline-gate), bằng chứng người duyệt và việc tự làm                                                                                  | Ai đã giữ quyền quyết định, vì sao bác một phương án và việc nào thực sự không dùng AI.                               |

## W1

Mở trước [hồ sơ W1](../../docs/evidence/pa6-workflow/w1/README.md) ở commit demo và các tab dưới đây. Dùng kết quả đã lưu khi chia sẻ màn hình.

| Mốc              | Thao tác và ý chính                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:15 · W1.1 | Đọc [yêu cầu](../../docs/evidence/pa6-workflow/w1/README.md#w11). Nêu mục tiêu sửa prompt, timeout và chạy lại 102 cặp. Tách quy tắc bảo vệ test trong repo khỏi yêu cầu gốc.                                                                                                   |
| 0:15–0:30 · W1.2 | Chạy `git diff --name-status b52f7ab c7b226f -- apps` rồi `git show --stat c7b226f`. Giải thích vì sao commit cha `dcb491b` chỉ bổ sung bằng chứng.                                                                                                                             |
| 0:30–0:55 · W1.4 | Mở [dòng 5–8](../../evaluation/official/solutions/reverse-words/s04.cpp#L5-L8). C1 cấm hàm reverse, C2 yêu cầu đảo tại chỗ. Người giao việc yêu cầu sửa vì lo Gemini thiếu ngữ cảnh. Chỉ vào [hai thay đổi của Codex](../../docs/evidence/pa6-workflow/w1/README.md#w14).       |
| 0:55–1:20 · W1.3 | Mở [bước chấm đỏ](https://github.com/JakeConal/leetkob/actions/runs/51009705286/job/157482599750) và [xanh](https://github.com/JakeConal/leetkob/actions/runs/51014679652/job/157499362004). Nêu 32/37 → 37/37, trừ oan 2 → 0 và một timeout phục hồi. Dịch vụ cũng ít lỗi hơn. |
| 1:20–1:35 · W1.5 | Đối chiếu [hai mốc AI-LOG](../../docs/evidence/pa6-workflow/w1/README.md#w15) với `c7b226f`. Nêu giới hạn của bằng chứng rồi chuyển sang W2.                                                                                                                                    |

**Khi tập** · Chạy [lệnh kiểm tra ngoại tuyến](../../docs/evidence/pa6-workflow/w1/README.md#w13) trước buổi demo. Nếu giám khảo hỏi thay đổi khác, mở [so sánh worker](../../docs/evidence/pa5-local/phase1.md), [diff 89fce5e → b8d19ea](https://github.com/JakeConal/leetkob/compare/89fce5e...b8d19ea) và [CI](https://github.com/JakeConal/leetkob/actions/runs/49122841870).

## Lệnh tra cứu W2–W4 từ gốc repo

```sh
git diff --name-status 4d1993c abcce8e
git show abcce8e -- .sonarcloud.properties
git log --oneline -- AGENTS.md
git show e531e07 -- AGENTS.md
git log --oneline 8a13df1..3d2d131
```

## Khoảng trống cần xử lý trước khi tự chấm

- **W1.1, W1.2 và W1.4** · Thiếu danh sách file được phép sửa trong brief. Có mã chạy trước yêu cầu và diff cô lập bản sửa, nhưng Git không xác nhận giờ giao việc. Chỉ nhận phần quyết định yêu cầu sửa đã ghi nhận. Chưa có bằng chứng thành viên tự viết bản vá. Không tự chấm đủ 16 điểm.
- **W2.2–W2.3** · SonarCloud đổi từ đỏ sang xanh sau thay đổi phân loại file test. Cần chỉ rõ AI góp phần gây lỗi ra sao. [PR #2](../../PA2.md) là bài kiểm tra cố ý và chỉ minh họa bảo vệ contract. Đối chiếu diff thực thay vì chỉ đọc nội quy.
- **W3.2–W3.3** · Chứng minh thứ tự sự cố, sửa hướng dẫn, lần áp dụng sau đó. Tìm hồ sơ thật nếu `e531e07` chỉ ghi bổ sung quy tắc theo rubric.
- **W4.2–W4.3** · Xác nhận người duyệt bằng bằng chứng có thể trình bày. Chỉ thành viên trực tiếp làm mới xác nhận việc `Tool: none` và lý do. Không dùng tác vụ do AI lập tài liệu này làm ví dụ.
