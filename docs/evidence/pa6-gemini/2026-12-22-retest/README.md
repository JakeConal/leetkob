# PA#6 · Chấm lại 102 cặp bằng Gemini 3.1 Flash-Lite

**Đạt cả hai bộ trong lượt thử riêng ngày 22/12/2026.** [GitHub Actions 51014679652](https://github.com/JakeConal/leetkob/actions/runs/51014679652/job/157499362004) dùng [workflow tạm](https://github.com/JakeConal/leetkob/commit/9ce0155969d505a97ce478999ba38b0f8ae3e619) xây checker và broker từ [c7b226f](https://github.com/JakeConal/leetkob/tree/c7b226fcfeb1dd30c73f10945a874c658cdb2b36). Job chạy từ 15:49:07 đến 15:57:15 theo giờ Việt Nam. Bước dự đoán mất 6 phút 50 giây. F10 vẫn cần job bắt buộc trên commit demo.

| Chỉ số official dev             | [Lượt đầu](../2026-12-22/README.md) | [Lượt này](summary.json) | Ngưỡng |
| ------------------------------- | ----------------------------------: | -----------------------: | -----: |
| Trừ oan                         |                                   2 |                        0 |      0 |
| Bắt đúng vi phạm kèm bằng chứng |                      32/37 (86,49%) |             37/37 (100%) |  ≥ 90% |
| Unsure                          |                       8/102 (7,84%) |                    0/102 |  ≤ 20% |
| Thiếu dự đoán                   |                                   0 |                        0 |      0 |
| Thời gian dự đoán               |                     13 phút 32 giây |           6 phút 50 giây |      — |

[102 dự đoán](predictions.jsonl) khớp đủ 102 khóa duy nhất của 47 bài, gồm 65 pass và 37 violation. Scorer gốc kiểm tra cả dòng và nội dung bằng chứng khi tính recall. [Bộ nhóm](team/summary.json) đạt 10/10, bắt đúng 4/4 vi phạm trên cùng image với `MODEL_OFF=1`. Đã chấm lại [dự đoán bộ nhóm](team/predictions.jsonl) và bộ dev cục bộ, cả hai kết quả khớp với CI.

## Những cặp đổi kết quả

- **Hai ca trừ oan đã chuyển sang pass.** [dynamic-array/s05 C3](../../../../evaluation/official/solutions/dynamic-array/s05.cpp#L7) có đối tượng tự giải phóng bộ nhớ. [reverse-words/s04 C2](../../../../evaluation/official/solutions/reverse-words/s04.cpp#L8) đảo trực tiếp trên chuỗi đầu vào. Việc dùng hàm thư viện thuộc C1.
- **Năm ca unsure đã chuyển sang violation đúng bằng chứng.** C2 của binary-search/s06 và sort-merge/s06 đến s09.
- **Ba ca unsure đã chuyển sang pass.** C1 và C2 của reverse-recursive/s02, C2 của reverse-words/s02. 92 cặp còn lại giữ nguyên kết luận.

## Phạm vi đánh giá và timeout

[Checker](../../../../evaluation/README.md#what-the-model-can-assess) dùng luật cứng trước. Gemini nhận đề bài, toàn bộ mã nguồn từng bài đã lọc và đánh số dòng, cùng các ràng buộc ngữ nghĩa. Prompt yêu cầu xét từng quy tắc độc lập, theo dõi dữ liệu và vòng đời đối tượng, tìm bằng chứng ngược và trả unsure nếu thiếu căn cứ. Kết quả này chỉ phản ánh bộ dev đã dùng để phân tích lỗi. Cần TA duyệt mọi violation và unsure trong ứng dụng.

[Broker](attempts.json) ghi 48 lần gọi cho 47 nhóm nội dung. Nhóm 32 timeout sau 35.006 ms và thành công ở lần kế tiếp sau 903 ms. Số nhóm chỉ dùng để nối những lần gọi có cùng nội dung, không phải mã bài. Không có HTTP 503 hay [unsure](causes.json). Trung vị 47 lần hoàn tất là 843 ms. Độ ổn định của dịch vụ cũng thay đổi giữa hai lần chạy nên chưa thể tách riêng tác động của prompt.

Giữ giới hạn 90 giây mỗi yêu cầu, giãn cách 6,5 giây, tối đa 100 lần gọi, 2.048 token đầu ra và trần 0,25 USD. Riêng lượt thử này hạ giới hạn dự phòng đầu vào từ 16.000 xuống 8.192. Broker kiểm tra số byte trước khi gửi, không cắt mã nguồn. Có 55.071 token đầu vào và 4.568 token đầu ra đã được báo cáo. Với đơn giá dự phòng 1 và 2 micro-USD mỗi token, broker tính 64.207 micro-USD cho các lần hoàn tất và giữ 12.288 micro-USD cho lần timeout. Chưa xác minh hóa đơn thực tế.

## Chấm lại cả hai bộ từ thư mục gốc

Lệnh sau dùng dự đoán đã lưu và không gọi model. File JSON đã được định dạng lại, JSONL giữ nguyên từng byte.

```bash
set -eo pipefail
node scripts/evaluation/sources.mjs verify evaluation/official
d=docs/evidence/pa6-gemini/2026-12-22-retest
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
