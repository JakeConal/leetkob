---
phase: 1
title: "Chuẩn bị máy, tài khoản và hợp đồng"
status: done
updated: 2026-12-22
priority: P1
effort: 3h
dependencies: []
---

# 01 · Điều kiện chạy và nộp bài

[Kế hoạch PA#5](plan.md) · [OpenSpec về bản phát hành](../../openspec/specs/quality-gate/spec.md#requirement-pa5-public-release-identity-and-availability) · [Bằng chứng theo tiêu chí](../../openspec/PA5.md)

**Đã chuẩn bị xong môi trường và tài khoản.** [Kiểm tra ngày 21/12](../../docs/evidence/pa5-acceptance/2026-12-21.md#public-deployment) ghi nhận HTTPS hoạt động và `/version` trả về đúng commit của tag `pa5`. Cả 85 tài khoản đều đăng nhập, khớp quyền và đăng xuất thành công.

| Nhóm tài khoản       | Phạm vi                                                                  | Cách đối chiếu                                            |
| -------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------- |
| 1 TA và 2 sinh viên  | Lớp dùng cho video                                                       | [Kịch bản 6 bước](phase-02-publish-and-appeals.md)        |
| 1 TA và 80 sinh viên | Lớp chạy tải riêng, mỗi lượt tạo lab mới                                 | [Kế hoạch cấp tài khoản](../../deploy/PA5-ACCOUNTS.md)    |
| 1 observer           | Tài khoản sinh viên không thuộc lớp nào, có tên trong danh sách cho phép | [Hợp đồng chỉ đọc](../../docs/contract/pa5-operations.md) |

## Hợp đồng và môi trường

- [Phúc khảo](../../docs/contract/pa5-appeals.md) và [quan sát hệ thống](../../docs/contract/pa5-operations.md) mô tả các API đã triển khai. [Bản nháp v2](../../docs/contract/v2/README.md) còn chứa các chức năng ngoài phạm vi PA#5.
- [Hướng dẫn chạy cục bộ](../../scripts/LOCAL.md) dùng model tắt khi kiểm tra. Đợt quay video trên Azure dùng NVIDIA NIM. [Run 6](../../load/RESULT.md#run-6-on-azure) dùng DeepSeek với hạn mức 0,25 USD/lab.
- [Quy tắc bỏ qua file riêng](../../.gitignore) tách dữ liệu đăng nhập khỏi Git. Việc kiểm tra bản ZIP cuối và duy trì truy cập trong kỳ chấm thuộc [giai đoạn 05](phase-05-release-and-evidence.md).
