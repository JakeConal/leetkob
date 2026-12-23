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
| 1:35–2:40 · W2 | [Job Test và cảnh báo](../../docs/evidence/pa6-workflow/w2/checks.json), [PR #93](https://github.com/JakeConal/leetkob/pull/93), [diff và CI](../../docs/evidence/pa6-workflow/w2/README.md#w23)    | Chỉ ra check nào phát hiện lỗi, bản sửa và cách kiểm tra các file test, label, contract không bị sửa để qua kiểm tra. |
| 2:40–3:20 · W3 | [AGENTS.md](../../AGENTS.md), [lịch sử W3](../../docs/evidence/pa6-workflow/w3/README.md), [log Format](../../docs/evidence/pa6-workflow/w3/format.json)                                            | Phân biệt sự cố, commit bổ sung quy tắc, lần quy tắc ngăn lỗi tái diễn.                                               |
| 3:20–4:00 · W4 | [Quyết định W4](../../docs/evidence/pa6-workflow/w4/README.md), [AI-LOG](../../AI-LOG.md#2026-12-23--pa6-w4)                                                                                        | Vì sao bác ưu tiên judge sớm, ai duyệt API F7 và vì sao chủ dự án tự cập nhật secret.                                 |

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

## W2

Mở trước [hồ sơ W2](../../docs/evidence/pa6-workflow/w2/README.md) và job Test của chính bản đang demo. Khi tập, dùng `c658cc0` để minh họa cách đối chiếu SHA.

| Mốc              | Thao tác và ý chính                                                                                                                                                                                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1:35–1:50 · W2.1 | Chỉ SHA ứng dụng, SHA cuối bước checkout và kết quả `npm test` của [job tương ứng](../../docs/evidence/pa6-workflow/w2/README.md#w21). Nêu riêng các check đỏ hoặc bỏ qua.                                                                                                                                                                       |
| 1:50–2:20 · W2.2 | Mở [AI-LOG và hai dòng test](../../docs/evidence/pa6-workflow/w2/README.md#w22). Trợ lý thêm test nhưng bỏ sót cấu hình. So sánh [SonarCloud đỏ](https://github.com/JakeConal/leetkob/runs/151001099858) với [xanh](https://github.com/JakeConal/leetkob/runs/151002691750). Giải thích vì sao test cố tình dùng quyền file và URL không hợp lệ. |
| 2:20–2:40 · W2.3 | Chạy `git diff --name-status 4d1993c abcce8e`. Mở [bản sửa](https://github.com/JakeConal/leetkob/commit/abcce8eadbde86213aba41e3d90bf2f74186d15e) và [kiểm tra nhãn](../../docs/evidence/pa6-workflow/w2/README.md#w23). Giữ nguyên assertion. CI phát hiện dữ liệu official đổi, người duyệt kiểm tra diff ngoài phạm vi đó.                    |

## W3

| Mốc              | Thao tác và ý chính                                                                                                                                                                                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2:40–2:50 · W3.1 | Mở [hướng dẫn dự án](../../AGENTS.md#stack-and-local-entry-points). Chỉ ra Go API 8080, NestJS 3001 của PA#2 và một quy tắc nghiệp vụ như cấm công bố trước hạn.                                                                                                                   |
| 2:50–3:05 · W3.2 | Mở [sự cố ở W2](../../docs/evidence/pa6-workflow/w3/README.md#w32). Tag `pa5` trùng đầu PR nhưng job chạy bản hợp nhất tạm. Dùng `git show fb70c15 -- AGENTS.md` để chỉ ra quy tắc được thêm sau đó.                                                                               |
| 3:05–3:20 · W3.3 | Mở [dòng 44](https://github.com/JakeConal/leetkob/blob/fb70c158b507d18c08ed26258d79f169b8e9951f/AGENTS.md#L44) và [hai kết quả](../../docs/evidence/pa6-workflow/w3/format.json). Job Format dùng `e3c53e7`. Vì vậy nhóm chạy lại lệnh trên `fb70c15` và ghi riêng kết quả cục bộ. |

Nếu giám khảo hỏi về quy tắc công bố điểm, mở [lịch sử FAQ-12 và lệnh chạy lại](../../docs/evidence/pa6-workflow/w3/README.md). Chuẩn bị log trước buổi demo, đóng trợ lý khi trình bày.

## W4

Mở sẵn [AI-LOG](../../AI-LOG.md#2026-12-23--pa6-w4) và [hồ sơ W4](../../docs/evidence/pa6-workflow/w4/README.md). Giữ màn hình cài đặt secret đóng trong suốt buổi trình bày.

| Mốc              | Thao tác và ý chính                                                                                                                                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3:20–3:35 · W4.1 | Chỉ hai dòng [Changed và Rejected](../../docs/evidence/pa6-workflow/w4/README.md#w41). D11 thêm kiểm tra hạn trước hàng đợi. Nhóm bỏ ưu tiên judge quá sớm vì thời gian đo tăng từ 29,153 lên 50,331 giây.                   |
| 3:35–3:50 · W4.2 | Mở [quyết định F7](https://github.com/JakeConal/leetkob/blob/34a26576b5ddc7e98f02d7175842b98787fe6b42/AI-LOG.md#L1286-L1290). Chủ dự án duyệt thay đổi API và giao diện. TA đặt trần cho lab. Sinh viên không thấy giới hạn. |
| 3:50–4:00 · W4.3 | Chỉ [Tool: none](../../AI-LOG.md#w43--manual-credential-update). Chủ dự án tự cập nhật secret để giữ kín khóa. Codex hỗ trợ chẩn đoán và kiểm tra lại kết nối.                                                               |

Nếu được hỏi thêm, dùng `git log --oneline 8a13df1..3d2d131` để giải thích D11 hoặc mở [số đo worker](../../docs/evidence/pa5-local/phase1.md#local-comparison). Trước buổi demo có thể chạy lại hai test ngoại tuyến trong hồ sơ W4.

## Khoảng trống cần xử lý trước khi tự chấm

- **W1.1, W1.2 và W1.4** · Thiếu danh sách file được phép sửa trong brief. Có mã chạy trước yêu cầu và diff cô lập bản sửa, nhưng Git không xác nhận giờ giao việc. Chỉ nhận phần quyết định yêu cầu sửa đã ghi nhận. Chưa có bằng chứng thành viên tự viết bản vá. Không tự chấm đủ 16 điểm.
- **W2.1** · Chốt SHA ứng dụng và mở log checkout trước khi ghi điểm. Job PR của tag `pa5` dùng bản hợp nhất tạm có cùng nội dung. Nếu SHA khác, lấy log đúng bản. W2.2 và W2.3 đã có bằng chứng kiểm tra lại ngày 23/12.
