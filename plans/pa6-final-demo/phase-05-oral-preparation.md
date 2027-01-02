---
phase: 5
title: "Ôn vấn đáp cá nhân"
status: pending
dependencies: []
---

# 05 · Ôn vấn đáp cá nhân

[Kế hoạch](plan.md) · [Bản đồ mã và test](../../openspec/PA6.md) · [Đặc tả](../../openspec/changes/complete-pa6-final-demo/specs/individual-oral/spec.md)

Mỗi thành viên tập giải thích một commit của mình, một phần của đồng đội và một đoạn do AI viết. Mỗi lượt khoảng hai phút, thay người hỏi và đặt câu hỏi tiếp theo. Đóng AI, chia sẻ toàn màn hình của người trả lời, đồng đội giữ camera bật và im lặng. Được tra mã, Git, test, checker, eval và dashboard. Có thể xin nhắc lại hoặc nói rõ mình sẽ tra ở đâu rồi tìm câu trả lời. Không yêu cầu viết code từ trí nhớ.

## Bốn nhóm câu hỏi

| Nhóm           | Câu hỏi luyện tập                                                                                      | Nơi tra và ý cần giải thích                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A · Đọc code   | Bài nộp đi qua đâu? Worker cũ ghi muộn sẽ ra sao?                                                      | [Nhận bài](../../apps/backend/internal/submit/http.go) → [job](../../apps/backend/internal/adapters/postgres/jobs.go) → [judge](../../apps/backend/internal/judge/worker.go) → [checker](../../apps/backend/internal/checking/check.go) → [review](../../apps/backend/internal/review/sample.go). Mở [test lease](../../apps/backend/internal/adapters/postgres/lease_telemetry_integration_test.go) để giải thích hậu quả nếu thiếu kiểm tra quyền ghi. |
| B · Quyết định | Vì sao polling 2 giây? Vì sao TA kiểm soát việc công bố?                                               | [Polling](../../apps/web/lib/live/submission-polling.ts) dừng khi đã có kết quả cuối, thử lại khi mất kết nối. So với SSE theo bối cảnh nhóm. Nêu chi phí request, độ trễ và điều kiện đổi hướng. [Publish](../../apps/backend/internal/adapters/postgres/publication_readiness.go) còn phụ thuộc deadline và review.                                                                                                                                    |
| C · Bằng chứng | Ai phát hiện sự cố CI? SLO hiện tại có phát hiện được không?                                           | [Post-mortem](../../docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md) ghi hai lần CI lỗi HTTP 429, PR #70 giãn nhịp và thêm cooldown. Hãy mở log thất bại, commit, lần chạy phục hồi và giải thích vì sao độ trễ judge không đo lỗi model trong CI.                                                                                                                                                                                           |
| D · Input mới  | Với bài C++ đã AC, constraint nào được quyết định trước? Nếu sai, ai chịu ảnh hưởng và bao nhiêu điểm? | [Luật cứng](../../apps/backend/internal/checker/hardrule/decide.go) → [xử lý ngữ nghĩa](../../apps/backend/internal/semantic/check.go) → [lấy mẫu](../../apps/backend/internal/review/sample.go) → [điểm](../../apps/backend/internal/publication/appeal.go). Dùng số điểm TA cấu hình, khoản trừ còn hiệu lực và giới hạn 0–10.                                                                                                                         |

## Lượt thực hành với input mới

1. Đọc code và dự đoán riêng từng constraint, gồm hard rule, có gọi model hay không, verdict, dòng chứng cứ, guardrail, khả năng vào queue và điều kiện Publish. Phân biệt kết quả biết chắc với kết quả phụ thuộc model hoặc mẫu ngẫu nhiên.
2. Khi tự tập, dùng [checker trong môi trường cách ly](../../apps/backend/checker/README.md) với `MODEL_OFF=1`. Semantic có thể trả unsure vì model bị tắt. Nếu giám khảo đưa input, rubric quy định một lượt chạy dùng model của nhóm. Chuẩn bị trước cơ chế gọi đã được phép, tách khóa khỏi mã sinh viên và không mở khóa trên màn hình.
3. So kết quả thật với dự đoán và chỉ đúng nhánh mã giải thích khác biệt. Nêu hậu quả cho sinh viên nếu TA xác nhận nhầm, cách phát hiện và cơ chế phúc khảo. Không khẳng định mọi pass đều được người duyệt.

## Điểm cá nhân

Với `n` người và tỷ lệ đóng góp `c` tính theo phần trăm, nếu `|c − 100/n| ≤ 5` điểm phần trăm thì hệ số đóng góp bằng 1. Ngoài khoảng này dùng `n × c / 100`. Giám khảo có thể điều chỉnh tỷ lệ theo bằng chứng.

| Mức | Trần | Dấu hiệu                                                                      |
| --- | ---: | ----------------------------------------------------------------------------- |
| A   |  1,2 | Giải thích đúng hành vi, lý do, cách kiểm tra và trả lời được câu hỏi sâu.    |
| B   |  1,0 | Nắm hành vi nhưng cần gợi ý hoặc chưa nắm đầy đủ lý do, cách kiểm tra.        |
| C   | 0,75 | Sai một phần hoặc chỉ đọc lại code.                                           |
| D   |  0,5 | Giải thích được rất ít, kể cả commit của mình.                                |
| E   |    0 | Không giải thích được code đã commit hoặc vắng không có lý do được chấp nhận. |

Hệ số cuối bằng giá trị nhỏ nhất trong 1,2, hệ số đóng góp và trần vấn đáp. Điểm cá nhân bằng điểm nhóm sau điều chỉnh nhân hệ số cuối, tối đa 100. Ví dụ nhóm 3 người đạt 80, tỷ lệ 45/40/15 và mức A/C/B thì điểm là 96/60/36. Vấn đáp không có điểm cộng riêng. Một bước demo lỗi ảnh hưởng điểm sản phẩm, cách giải thích ảnh hưởng mức cá nhân.

Nếu vắng, gửi minh chứng hợp lệ trước buổi hoặc trong 2 ngày làm việc sau buổi để được xem xét xếp lại một lần. Nếu thắc mắc điểm, trả lời email kết quả trong 7 ngày.
