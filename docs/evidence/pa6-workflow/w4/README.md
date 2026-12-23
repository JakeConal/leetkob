# W4 · Những quyết định nhóm giữ lại

[OpenSpec](../../../../openspec/PA6.md) · [Kịch bản 40 giây](../../../../plans/pa6-final-demo/phase-02-llm-workflow.md#w4) · [AI-LOG ngày 23/12](../../../../AI-LOG.md#2026-12-23--pa6-w4)

## W4.1

**Changed · Điều kiện công bố điểm.** [D11](https://github.com/JakeConal/leetkob/blob/3d2d131ce1c2439ba5f29edecdbfc948d1ec990f/AI-LOG.md#L83-L88) ghi nhận ứng dụng chỉ kiểm tra hàng đợi duyệt và bỏ sót hạn nộp. Theo FAQ-12, khi lab còn mở thì phải trả `lab-still-open` ngay cả khi còn bài chờ duyệt. [a307bb7](https://github.com/JakeConal/leetkob/commit/a307bb729939cc9ed9ae43d748ba3d0931f79cfc) sửa hợp đồng và test. [d03e4c7](https://github.com/JakeConal/leetkob/blob/d03e4c786bc1b14fc4fd65ebfec352cf2cd3aa28/apps/api/src/domain/publication-service.ts#L59-L75) kiểm tra hạn trước hàng đợi. [3d2d131](https://github.com/JakeConal/leetkob/commit/3d2d131ce1c2439ba5f29edecdbfc948d1ec990f) cập nhật giao diện và hướng dẫn. [Hồ sơ W3](../w3/README.md) có lệnh chạy lại hai test trước và sau khi sửa.

**Rejected · Ưu tiên judge quá sớm.** [Nhật ký worker](https://github.com/JakeConal/leetkob/blob/7786b4dc0fe3719bfe101d5fc580969223755315/AI-LOG.md#L1187-L1191) ghi phương án trợ lý đề xuất là hoãn check mới ngay khi tám job judge đang đợi. [Số đo cục bộ](../../pa5-local/phase1.md#local-comparison) cho thấy cả hai lượt đều có 80 AC nhưng thời gian toàn lượt tăng từ 29,153 lên 50,331 giây. p95 phía client gần như giữ nguyên, từ 27,468 lên 27,490 giây.

[Bản giữ lại tại b8d19ea](https://github.com/JakeConal/leetkob/blob/b8d19eac89801e1ebb3f6ee67aeda95bad46f115/apps/backend/internal/adapters/postgres/jobs.go#L730-L764) chỉ tính các job judge đã đợi từ 30 đến dưới 60 giây. [Test](https://github.com/JakeConal/leetkob/blob/b8d19eac89801e1ebb3f6ee67aeda95bad46f115/apps/backend/internal/adapters/postgres/judge_priority_integration_test.go#L30-L46) cho thấy job thứ tám vừa vào chưa đủ để hoãn check. Commit này lưu số đo của thử nghiệm bị bác và mã cuối cùng. Không gán cho phương án bị bác một commit riêng.

## W4.2

**Chủ dự án duyệt thay đổi hợp đồng F7.** [AGENTS.md trước khi sửa](https://github.com/JakeConal/leetkob/blob/74da321bd43c38ec6cc103496e66e44a567c3a18/AGENTS.md#L48-L52) yêu cầu hỏi trước khi đổi API. Trợ lý đề xuất phạm vi, chủ dự án đồng ý thay đổi API và giao diện TA trước khi Codex triển khai. [AI-LOG trong 34a2657](https://github.com/JakeConal/leetkob/blob/34a26576b5ddc7e98f02d7175842b98787fe6b42/AI-LOG.md#L1286-L1290) ghi quyết định. Ngày 23/12, người duyệt xác nhận vai trò chủ dự án.

- [Hợp đồng F7](https://github.com/JakeConal/leetkob/blob/34a26576b5ddc7e98f02d7175842b98787fe6b42/docs/contract/pa3-api.md#L94-L99) cho phép TA đặt `limits.budgetCapMicros` từ 1 đến 250.000 micro-USD mỗi lab. Bỏ trống thì dùng 250.000. Chỉ TA được phân công thấy giới hạn. Phê duyệt thay đổi này không cấp quyền gọi model tính phí.
- [PR #103](https://github.com/JakeConal/leetkob/pull/103) đưa thay đổi vào `289409e`. [Test HTTP](https://github.com/JakeConal/leetkob/blob/34a26576b5ddc7e98f02d7175842b98787fe6b42/apps/backend/internal/httpapi/guardrails_integration_test.go#L34-L58) kiểm tra giới hạn một micro-USD và dữ liệu trả cho từng vai trò. Dùng nhật ký để xác định người duyệt, dùng diff để xác định nội dung đã triển khai.

## W4.3

**[Tool: none](../../../../AI-LOG.md#w43--manual-credential-update) · Tự cập nhật secret.** Ngày 22/12, chủ dự án tự cập nhật khóa Gemini trong GitHub Actions để giữ kín khóa. Ngày 23/12, chủ dự án xác nhận thao tác này không dùng trợ lý AI và cho biết lý do.

[Nhật ký gốc tại b52f7ab](https://github.com/JakeConal/leetkob/blob/b52f7ab05206d369a287b43a11daa9359bc987d2/AI-LOG.md#L1244-L1254) ghi người dùng đã cập nhật secret rồi yêu cầu kiểm tra lại. [Lượt kiểm tra trước](https://github.com/JakeConal/leetkob/actions/runs/51006035603/job/157470370468) thất bại và [lượt sau](https://github.com/JakeConal/leetkob/actions/runs/51006904563/job/157473263260) thành công. Hai job chỉ cho thấy kết quả kết nối. Xác nhận của chủ dự án là căn cứ về người thao tác và lý do.

Khi chia sẻ màn hình, chỉ mở AI-LOG. Giữ kín màn hình cài đặt và giá trị khóa. Chẩn đoán lỗi, kiểm tra lại kết nối và viết tài liệu đều có Codex hỗ trợ.

## Đối chiếu ngoại tuyến

Ngày 23/12, hai test chọn lọc trên `34a2657` đều đạt với Go 1.27.5 và Node 24.18.0. Test Go kiểm tra giá trị mặc định và đầu vào sai. Test web kiểm tra đổi USD sang micro-USD và ẩn giới hạn theo vai trò. Diff với bản merge trống. Lệnh đầu đọc lại số đo đã lưu. Không chạy lại tải hay gọi Gemini.

```bash
set -eo pipefail
git show b8d19ea:docs/evidence/pa5-local/phase1.json |
  jq '[.baseline, .earlyPriorityExperiment] | map([.elapsedMs, .latencyMs.p95, .judgeVerdicts.AC])'
git diff --exit-code 34a2657 289409e
out=$(mktemp -d)
git archive 34a2657 apps/backend apps/web | tar -x -C "$out"
ln -s "$PWD/node_modules" "$out/node_modules"
(cd "$out/apps/backend" && go test -count=1 -race -v -run '^TestLabBudgetCapBoundaries$' ./internal/labs)
(cd "$out/apps/web" && node --import tsx --test --test-name-pattern='lab budget' test/guardrails.test.ts)
```
