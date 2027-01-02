---
phase: 3
title: "Tự đánh giá và nộp báo cáo PA#6"
status: pending
dependencies: [1, 2]
---

# 03 · Báo cáo của nhóm

[Kế hoạch](plan.md) · [25 dòng bằng chứng](../../openspec/PA6.md) · [Đặc tả](../../openspec/changes/complete-pa6-final-demo/specs/individual-oral/spec.md)

**Hạn nộp link commit trên Classroom là 22:00 ngày 05/01/2027.** Lấy mẫu đính kèm bài PA#6 ngay khi có thể. Mẫu Markdown trong `template-submission/` dành cho bài nộp ZIP. Giữ nguyên [báo cáo PA#5](../../SELF_ASSESSMENT_REPORT.md).

## Bốn phần trong mẫu chính thức

1. **Who did what** · Từng thành viên ghi phần đã làm, commit hoặc PR chính và tỷ lệ đóng góp. Cả nhóm thống nhất tổng 100%. Đối chiếu bằng `git log --author="Tên thành viên" --oneline`, diff, review và công việc kiểm thử. Không tự chia đều theo số commit. Ai không đồng ý gửi email cho giảng viên trước hạn kèm tỷ lệ đề xuất.
2. **Final build** · Chấm lần lượt F1–F11 trên 60. Full khi có backend thật, phiên riêng và dữ liệu còn sau reload. Partial bằng một nửa nếu thiếu phần, phải thử lại, chỉ thấy trong video hoặc API không chặn. None nếu thiếu hoặc giả lập bằng mock, state frontend hay chỉnh DB.
3. **LLM workflow** · Chấm từng dòng theo cột mức điểm trong OpenSpec, tối đa 40. W1.2 và W3.2 chỉ có 2 hoặc 0. Dẫn đến đúng file, dòng, commit, test hay CI có thể mở khi chia sẻ màn hình.
4. **What does not work yet** · Ghi giới hạn thật sau diễn tập, nhất là khác biệt giữa SHA demo với [SHA đã kiểm tra F4](../../docs/evidence/pa6-sandbox/2026-12-22-main/README.md) và [SHA đã chấm F10](../../docs/evidence/pa6-gemini/2026-12-22-main/README.md), brief, lịch sử chỉ dẫn và tác vụ tự làm nếu vẫn thiếu.

## Kiểm tra trước khi nộp

- Xuất một file `SELF_ASSESSMENT_REPORT.pdf` ở gốc repo. Mở lại kiểm tra đủ bốn phần, không mất dòng và không lộ thông tin riêng. PA#6 không yêu cầu ZIP, tổng điểm trong tên file, `OWNERS.md` hay slide.
- Sau khi nhóm chốt và commit PDF, dùng `git log -1 --format=%H -- SELF_ASSESSMENT_REPORT.pdf`. Mở link commit đã push để kiểm tra file rồi một thành viên nộp link trên Classroom. Ghi nhận xác nhận nộp, không suy ra đã nộp từ commit.
- Nếu phiên bản demo cải thiện sau ngày nộp, chuẩn bị bảng ngắn gồm mã dòng, kết quả cũ, thay đổi và bằng chứng mới để báo ngay đầu buổi.

## Hiệu chỉnh tự chấm

Chênh lệch bằng tổng nhóm tự chấm trừ điểm nhóm giám khảo xác nhận. Dòng không trình bày được tính là đã nhận nhưng chưa làm.

| Chênh lệch    |                           Điều chỉnh |
| ------------- | -----------------------------------: |
| Trong ±10     |                                    0 |
| +11 đến +20   |                                   −3 |
| +21 đến +30   |                                   −6 |
| Trên +30      |                                  −10 |
| −21 trở xuống |                                   −3 |
| Thiếu PDF     | −10 và tính tỷ lệ đóng góp bằng nhau |

Bảng rubric trang 12–13 không nêu riêng khoảng −20 đến −11. Không tự đặt mức phạt. Điểm nhóm sau điều chỉnh thấp nhất là 0. Xem [hệ số từng người](phase-05-oral-preparation.md).
