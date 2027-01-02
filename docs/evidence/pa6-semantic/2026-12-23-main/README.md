# PA#6 F6 · Kiểm tra ràng buộc ngữ nghĩa

[Gemini 3.1 Flash-Lite](https://github.com/JakeConal/leetkob/actions/runs/51227173967/job/158231332028) xử lý **71 cặp ngữ nghĩa của 47 bài** ngày 23/12/2026. Bộ luật xử lý 31 cặp còn lại. [Scorer chính thức](summary.json) nhận đúng 37/37 vi phạm, không trừ oan, không thiếu kết quả và không có unsure.

Bản đã kiểm tra là [`5bb1c02e096ed2766f4dae496dae04fd2c4b1189`](https://github.com/JakeConal/leetkob/commit/5bb1c02e096ed2766f4dae496dae04fd2c4b1189) sau [PR #115](https://github.com/JakeConal/leetkob/pull/115). Cây mã nguồn trùng đầu PR `f1caa9bfbaac7e248f9b03b99156e6a30ad8a412`. [CI tự động trên main](https://github.com/JakeConal/leetkob/actions/runs/51227139187) giữ tạm dừng gọi model. Chỉ có một lần kích hoạt thủ công cho SHA này.

## Đối chiếu kết quả

| Phạm vi                                                                   | Cặp | Pass | Violation | Unsure |
| ------------------------------------------------------------------------- | --: | ---: | --------: | -----: |
| [Gemini trên bộ chính thức](semantic-batches.jsonl)                       |  71 |   43 |        28 |      0 |
| Luật cứng trên bộ chính thức                                              |  31 |   22 |         9 |      0 |
| [Tổng bộ chính thức](predictions.jsonl)                                   | 102 |   65 |        37 |      0 |
| [Bộ nhóm offline](team/predictions.jsonl) chấm [riêng](team/summary.json) |  10 |    6 |         4 |      0 |

Ví dụ `sort-merge/s04` có hai vi phạm cùng trích dòng 11. Luật cứng phát hiện lời gọi thư viện ở C1. Gemini chỉ nhận C2 để xét yêu cầu tự cài merge sort. Mở hai dòng cùng ID trong file dự đoán và đối chiếu với danh sách cặp ngữ nghĩa. Kết quả này chỉ đo bộ dữ liệu đã chạy.

## Bằng chứng lượt gọi

- [Job thủ công](https://github.com/JakeConal/leetkob/actions/runs/51227173967/job/158231332028) chạy 09:21:15–09:28:12 giờ Việt Nam. [Tổng hợp broker](model-summary.json) có 47 lượt hoàn tất, 47 ID phản hồi khác nhau, không phải sửa hay thử lại. Số token được báo cáo là 55.072 vào và 4.481 ra. [Đơn giá dự phòng](../../../../scripts/evaluation/real-eval-policy.mjs) lần lượt 1 và 2 micro-USD mỗi token. Tổng ghi nhận 64.034 trên 250.000 micro-USD. Chưa đối chiếu hóa đơn nhà cung cấp.
- Đã kiểm tra 128 file ghim và tách 59 file dự đoán không chứa nhãn hay test. Trong container chỉ đọc, tắt mạng, dùng [Discover](../../../../apps/backend/internal/checker/dataset.go), [quy tắc phân loại](../../../../apps/backend/internal/checker/hardrule/decide.go) và [Sanitize](../../../../apps/backend/internal/semantic/sanitize.go) của cùng cây mã để dựng lại phần dữ liệu từng bài. Đối chiếu SHA-256 của hướng dẫn cố định, ký tự xuống dòng và JSON theo [công thức của broker](../../../../apps/backend/internal/broker/broker.go). Cả 47 mã băm phân biệt đều khớp yêu cầu đầu tiên trong log broker và checker. Ghép theo mã băm, không suy từ thứ tự hay số lượt.
- [Artifact gốc](https://github.com/JakeConal/leetkob/actions/runs/51227173967/artifacts/17617898519) có SHA-256 `06cd0965ea0b306e34f0727c5b47422ea88e07a3220a3baed86fef2f9b9695d3`, đã đối chiếu tệp tải về. Hạn lưu 06/01/2027, trước ngày thi. Repo giữ dự đoán, điểm và dữ liệu đã lọc. Không lưu prompt, ID nhà cung cấp hay log thô.

## Dữ liệu sinh viên và G5

[20 test và 10 test con](local-tests.json) chạy lại với Go 1.27.5 và race detector tại cùng SHA. Không bỏ qua ca nào trong nhóm đã chọn. [Test tích hợp](../../../../apps/backend/internal/adapters/postgres/semantic_submission_test.go) dùng PostgreSQL 18.7, worker quyền hạn chế, chấm và phân tích C++ trong Docker. Transport HTTP giả lập kiểm tra cả lượt đầu và lượt sửa. Chỉ gửi đề, C2–C4 và mã đánh số đã lọc. Đã loại C1, tên, UUID, email, chú thích, test và mức trừ.

Phản hồi đầu tự đặt điểm và mức trừ nên bị từ chối. Sau lượt sửa, queue TA có C1 pass, C2 violation kèm dòng 5 gốc, C3 pass và C4 unsure. Mức cấu hình lần lượt 0,50 / 1,00 / 1,50 / 2,00. Hai mục C2 và C4 cần duyệt. Không có điểm được công bố.

CI dùng bài chính thức đã ẩn danh. Kiểm tra lọc danh tính và khôi phục chứng cứ dựa trên ca tích hợp có dữ liệu giả. [Diễn tập trực tiếp](../../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#f6) vẫn cần bài mới trên bản triển khai. Chưa thay đổi DeepSeek trên VM.

## Chấm lại không gọi model

Từ gốc repo ở commit có tài liệu này, dùng Bash và Node 22.13 trở lên. Đã đối chiếu hai kết quả chấm lại với artifact.

```bash
set -eo pipefail
node scripts/evaluation/sources.mjs verify evaluation/official
d=docs/evidence/pa6-semantic/2026-12-23-main
out=$(mktemp -d)
node evaluation/official/eval.mjs --data evaluation/official --predictions "$d/predictions.jsonl" --json "$out/summary.json" > "$out/dev.log"
node --input-type=module - "$d" "$out" <<'NODE'
import {prepareTeamData, scoreTeam} from './scripts/evaluation/team-eval.mjs'
const [d, out] = process.argv.slice(2)
prepareTeamData(out + '/data')
scoreTeam(out + '/data', d + '/team/predictions.jsonl', out + '/team.json')
NODE
diff -u <(jq -S . "$out/summary.json") <(jq -S . "$d/summary.json")
diff -u <(jq -S . "$out/team.json") <(jq -S . "$d/team/summary.json")
```

Với PostgreSQL thử nghiệm riêng qua `POSTGRES_URL` và Docker, chạy lại nhóm test cục bộ.

```sh
(
  cd apps/backend
  go test -p=1 -race -count=1 -json ./internal/semantic ./internal/checking ./internal/adapters/postgres ./internal/checker ./internal/broker ./internal/httpapi \
    -run '^(TestSemanticIdentityAndCommentBoundaries|TestSemanticIdentityCollisionStopsDispatch|TestSemanticTrailingCommentKeepsPhysicalLine|TestSemanticEmptyEvidenceCannotSupportViolation|TestSemanticSubmissionToReview|TestInvalidModelScoreDoesNotSetTheDeduction|TestNonAcceptedSubmissionMakesNoModelCallAndStoresNothing|TestFakeModelSemanticFindingKeepsConfiguredDeduction|TestBrokerModelSendsOnlyClosedSanitizedRequestAndCapability|TestBrokerModelForwardsRepairAsAControlFlag|TestBrokerForwardsOneFixedSanitizedRequest|TestBrokerRepairRetryAppendsOnlyTheFixedNote|TestBlockCommentPreservesLineNumbersAndRestoresOriginal|TestOnlinePathDoesNotReadCredentialFiles|TestDuplicateMissingAndUnknownConstraintsFailSchema|TestInvalidSchemaBecomesUnsureWithoutUnboundedRetry|TestNumberedEvidencePrefixIsAccepted|TestUnsafeTransformsAreNotSent|TestFabricatedEvidenceBecomesUnsure|TestModelFailuresReachReviewQueue)$'
)
```
