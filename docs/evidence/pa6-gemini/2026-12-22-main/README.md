# F10 · Kết quả trên main ngày 22/12/2026

**Đạt cả hai bộ trên [`ecb638088d9fb0ce0440e504cc97ed9e7a9cdd18`](https://github.com/JakeConal/leetkob/commit/ecb638088d9fb0ce0440e504cc97ed9e7a9cdd18).** Đây là commit merge [PR #99](https://github.com/JakeConal/leetkob/pull/99). [Quality Gate 51018972387](https://github.com/JakeConal/leetkob/actions/runs/51018972387) được kích hoạt thủ công đúng một lần trên main, với SHA đầy đủ. Kết quả thuộc commit này. Các commit bổ sung tài liệu sau đó không được chấm lại bằng Gemini.

| Bộ dữ liệu                                             | Dự đoán | Bắt đúng vi phạm | Trừ oan | Unsure | Thiếu | Scorer                   |
| ------------------------------------------------------ | ------: | ---------------: | ------: | -----: | ----: | ------------------------ |
| [Team, MODEL_OFF=1](team/predictions.jsonl)            |   10/10 |              4/4 |       0 |      0 |     0 | [Đạt](team/summary.json) |
| [Official dev, luật cứng và Gemini](predictions.jsonl) | 102/102 |            37/37 |       0 |      0 |     0 | [Đạt](summary.json)      |

## Mở khi demo

1. Mở [Real model assessment (trusted)](https://github.com/JakeConal/leetkob/actions/runs/51018972387/job/157513834756). Đây là tên check trong [cấu hình bảo vệ main](https://api.github.com/repos/JakeConal/leetkob/branches/main) tại thời điểm kiểm tra. Chỉ ra hai bước **Score trusted team cases offline** và **Run trusted broker, candidate prediction, and scoring** trên cùng image.
2. Mở [lệnh checker](../../../../apps/backend/checker/README.md#pa6-team-and-dev-evaluation) và [workflow tại SHA đã chấm](https://github.com/JakeConal/leetkob/blob/ecb638088d9fb0ce0440e504cc97ed9e7a9cdd18/.github/workflows/quality.yml#L183). Trước khi chạy model, CI xác minh 128 file gốc và chấm bộ nhóm không có mạng. Chỉ broker giữ khóa. Checker chỉ nhận dữ liệu dự đoán.
3. Mở hai file kết quả trong bảng. Scorer gốc đòi hỏi không trừ oan, recall ít nhất 90% kèm bằng chứng đúng, unsure tối đa 20%. CI còn yêu cầu đủ dự đoán. Đã đối chiếu 102 khóa duy nhất của 47 bài với nhãn gốc và chấm lại độc lập cả hai bộ. Kết quả khớp CI.

[CI trên PR](https://github.com/JakeConal/leetkob/actions/runs/51017825920) và [CI tự động sau merge](https://github.com/JakeConal/leetkob/actions/runs/51018943369) chạy bước chấm nhóm trong Test. Cả hai bỏ qua job model do `REAL_EVAL_ENABLED=false`. Bằng chứng chấm dev đến từ lần kích hoạt thủ công trên main. VM vẫn giữ DeepSeek.

## Thời gian và dự phòng chi phí

Job chạy từ 16:11:19 đến 16:19:52 giờ Việt Nam, tổng cộng 8 phút 33 giây. Bước dev mất 7 phút 14 giây. [Thống kê broker](attempts.json) ghi nhận 51 lần gọi Gemini 3.1 Flash-Lite. Có 48 phản hồi hoàn tất và 3 lần HTTP 503. Các nhóm 1, 8 và 10 đều thành công sau khi thử lại. Không có timeout hay [nguyên nhân unsure](causes.json). Số nhóm chỉ liên kết các lần gọi cùng nội dung trong lượt này.

Tổng sử dụng được báo cáo là 56.069 token vào và 4.219 token ra. Broker tính 64.507 micro-USD cho các lần hoàn tất, giữ thêm 3 × 12.288 micro-USD cho các lần lỗi. Tổng dự phòng là **101.371 trên 250.000 micro-USD**. Chưa xác minh phí thực tế. Kết quả trên bộ dev không bảo đảm độ chính xác trên bài mới.

## Lưu trữ và chấm lại offline

[Artifact gốc](https://github.com/JakeConal/leetkob/actions/runs/51018972387/artifacts/17531271789) có tên `real-eval-51018972387-1`, hạn lưu ngày 05/01/2027, trước ngày thi. SHA-256 của gói do GitHub báo là `f39068480d3bf1c95315e6b271ad2a8cd5190a58d2694100d324cf73399ee7f5`. Hai file JSONL giữ nguyên từng byte. Các file summary giữ nguyên giá trị. Thống kê đã lược bỏ định danh và nội dung yêu cầu, không lưu log thô.

Chạy từ thư mục gốc repo bằng Bash. Các lệnh dưới đây dùng file đã lưu, không cần khóa hay gọi model.

```bash
set -eo pipefail
node scripts/evaluation/sources.mjs verify evaluation/official
d=docs/evidence/pa6-gemini/2026-12-22-main
out=$(mktemp -d)
node evaluation/official/eval.mjs --data evaluation/official --predictions "$d/predictions.jsonl" --json "$out/summary.json" > "$out/dev.log"
node --input-type=module - "$d" "$out" <<'NODE'
import {prepareTeamData, scoreTeam} from './scripts/evaluation/team-eval.mjs'
const [d, out] = process.argv.slice(2)
prepareTeamData(out + '/data')
scoreTeam(out + '/data', d + '/team/predictions.jsonl', out + '/team.json')
NODE
for result in summary.json team.json; do jq -e '.pass and .missing == 0' "$out/$result"; done
diff -u <(jq -S . "$out/summary.json") <(jq -S . "$d/summary.json")
diff -u <(jq -S . "$out/team.json") <(jq -S . "$d/team/summary.json")
```
