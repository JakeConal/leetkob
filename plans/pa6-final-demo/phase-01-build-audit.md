---
phase: 1
title: "Kiểm tra sản phẩm trên bản demo"
status: in-progress
dependencies: []
---

# 01 · Kiểm tra sản phẩm

[Kế hoạch](plan.md) · [Bảng F1–F11](../../openspec/PA6.md) · [Đặc tả](../../openspec/changes/complete-pa6-final-demo/specs/final-build/spec.md)

## Mốc kiểm tra

1. Ghi commit của ứng dụng, phiên bản triển khai và CI. Đối chiếu `git log -1 --format=%H` với [endpoint phiên bản](../../apps/web/app/version/route.ts). Kiểm tra commit đã push và mọi máy đều ở đúng bản.
2. Trên môi trường thử riêng đủ PostgreSQL, Docker, Landlock và Go 1.27.5, chạy [các lệnh của repo](../../AGENTS.md#commands). Ghi rõ test bị bỏ qua. Không dùng model thật trong unit hay contract test.
3. Chạy [luồng 7 phút](phase-04-demo-rehearsal.md) trên bản sẽ trình bày. Với mỗi dòng F, ghi mức Full, Partial hoặc None, kết quả thực tế và bằng chứng. Lần chạy tải PA#5 không được chấm lại.

## Những ca cần tách khỏi luồng chính

| Nhãn   | Cách kiểm chứng                                                                                                                            | Quan sát mong đợi                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| T1, H3 | Mở phiên TA lớp khác để đọc lab, queue và thử Publish. Thử Publish bằng SV.                                                                | API từ chối theo vai trò hoặc che tài nguyên. Tải lại không đổi dữ liệu.                                                           |
| Q1     | Chỉ ở môi trường được phép điều khiển worker, dừng worker trước khi nộp, giữ ID rồi khởi động lại.                                         | Từ queued đến đúng một kết quả chấm. Kiểm tra lịch sử và trace, không gửi bài lần nữa.                                             |
| M1–M9  | Đối chiếu từng ca bên dưới với log CI. Khi được yêu cầu chỉ dùng bộ kiểm tra có sẵn trong sandbox đủ điều kiện.                            | Có kết quả từng ca thực thi. Không suy ra pass từ tên job.                                                                         |
| D1, G5 | Thử ca bẫy theo [test hard rule](../../apps/backend/internal/checker/hardrule/decide_test.go), đối chiếu các constraint với log gọi model. | Luật đã quyết định không đi qua model. Mức trừ thuộc cấu hình TA.                                                                  |
| G1–G4  | Mở [test giới hạn](../../apps/backend/internal/semantic/limits_test.go) cho G1–G3. Chuẩn bị lab có cap thấp cho G4.                        | Schema sai, bằng chứng không khớp, timeout hoặc hết hạn mức dẫn tới unsure kèm lý do. G1–G3 chỉ kiểm tra bằng test trong buổi thi. |
| H1, H2 | Kiểm tra [mẫu theo lab](../../apps/backend/internal/review/sample.go). Thử API Publish sau hạn khi đã xử lý xong bài nhưng còn review.     | Server chọn ngẫu nhiên ổn định, làm tròn lên 10% pass. Yêu cầu bị chặn vì review, không nhầm với lỗi chưa hết hạn.                 |
| A1–A3  | Thử trước Publish, sai chủ rồi đúng chủ. Kiểm tra sau khi TA xử lý.                                                                        | Hai lần đầu 404. Ghi nhận TA, thời gian, lý do và điểm theo quyết định.                                                            |

### F4 · Đối chiếu tên test

Trong [live_test.go](../../apps/backend/internal/sandbox/live_test.go), mỗi tên dưới đây có tiền tố `Test`.

| Kiểm soát                  | Test                                  | Kiểm soát                                | Test                               |
| -------------------------- | ------------------------------------- | ---------------------------------------- | ---------------------------------- |
| M1 · Không mạng            | NetworkIsolation                      | M2 · CPU                                 | CPULimit                           |
| M3 · Hết giờ hủy container | WallDeadlineRemovesTheContainer       | M4 · RAM và swap                         | MemoryLimitIncludesSwapAndReadback |
| M5 · Số tiến trình         | ProcessCeilingDoesNotAffectAnotherRun | M6 · Đầu ra                              | OutputCollectionStaysBounded       |
| M7 · Không root            | NonRootIdentity                       | M8 · Không mount host hoặc Docker socket | NoHostMountOrDockerSocket          |
| M9 · Không có bí mật       | SecretsStayOutOfEnvFilesAndIncludes   |                                          |                                    |

### F10 · Đường chạy cần kiểm tra

- Dùng nguyên [lệnh checker đã cô lập](../../apps/backend/checker/README.md) với `MODEL_OFF=1`, đầu vào chỉ chứa dữ liệu dự đoán. Kiểm tra JSONL và chạy scorer ở môi trường tin cậy. Không đưa label, scorer hoặc credential vào sandbox. Không biên dịch hay phân tích bài nộp trên host.
- Mở log CI theo SHA. Xác định bước chạy checker cho [dev](../../evaluation/official/) và [bộ nhóm](../../evaluation/team-cases/README.md), bước gọi `eval.mjs` và tên check bắt buộc trên main. Phân biệt kiểm tra nhãn với chấm điểm. Ghi thiếu nếu một trong các bước không có bằng chứng.
- Nếu cần thay đổi workflow, tách thành đề xuất riêng để nhóm duyệt. Không tự đổi cấu hình, mở lại job tính phí hay giảm yêu cầu bảo vệ nhánh.
