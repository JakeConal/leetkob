# F10 · Hai bộ dữ liệu trên main ngày 24/12/2026

**SHA đã chấm** · [`89a3686a3f7054e830529e28dcaaacbbc39fb577`](https://github.com/JakeConal/leetkob/commit/89a3686a3f7054e830529e28dcaaacbbc39fb577) sau [PR #132](https://github.com/JakeConal/leetkob/pull/132). [Test](https://github.com/JakeConal/leetkob/actions/runs/51547753931/job/159311987235) là check bắt buộc trên main, chạy hai bộ dữ liệu kể cả khi tạm dừng gọi model tự động. [Lượt Gemini riêng](https://github.com/JakeConal/leetkob/actions/runs/51547787685/job/159312109225) được duyệt một lần cho SHA trên. Commit tài liệu bổ sung sau đó không có lượt gọi mới.

## Bằng chứng nào dùng cho việc gì

| Nguồn                                                                               | Bộ nhóm                                      | Dev chính thức                                 | Giới hạn                                                                       |
| ----------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------ |
| [Push main](https://github.com/JakeConal/leetkob/actions/runs/51547753931)          | [10 cặp, bắt 4/4](offline/team-summary.json) | [102 cặp, bắt 37/37](offline/dev-summary.json) | 31 cặp luật cứng, 71 cặp dùng phản hồi phát lại. Job có phí bị bỏ qua.         |
| [Kích hoạt thủ công](https://github.com/JakeConal/leetkob/actions/runs/51547787685) | [10 cặp, bắt 4/4](team/summary.json)         | [102 cặp, bắt 37/37](summary.json)             | Gemini 3.1 Flash-Lite qua broker trên CI. DeepSeek trên VM cần kiểm tra riêng. |

Mỗi bộ đều có 0 trừ oan, 0 unsure và 0 thiếu. Scorer gốc yêu cầu recall ít nhất 90%, không trừ oan và unsure tối đa 20%. Driver kiểm tra thêm không thiếu dự đoán. Không suy rộng điểm trên bộ dev sang bài mới.

- **PR** · [Test](https://github.com/JakeConal/leetkob/actions/runs/51546615910/job/159308246617) checkout bản hợp nhất tạm `1d0d3bdb5cceafd9a5ecc2cb23870e9a9252dd86`. Đầu PR là `a4fb6587c72dc8bef8f47c2bda05f1e7fb636152`. Hai cây mã nguồn trùng nhau và không có khác biệt nội dung với bản merge. Hai summary của PR và push trùng từng byte với kết quả Docker tại `aa3f61d2af58b5ccc4a409083276dfe172b9b4d9`.
- **Main** · Đã đối chiếu SHA cuối bước checkout của cả 7 job chạy tự động và 8 job thủ công, gồm cả hai checkout của job có phí. Tất cả khớp SHA đã chấm. SonarCloud riêng trên main vẫn báo C do ba cảnh báo ở `deploy/azure.json`.
- **So sánh** · Đối chiếu bằng khóa bài nộp và constraint. Cả 102 kết luận giống nhau. [Chín cặp khác dòng chứng cứ](evidence-diff.json) giữa [bản ghi dùng phát lại](../../pa6-semantic/2026-12-23-main/predictions.jsonl) và [lượt mới](predictions.jsonl). Ví dụ `dynamic-array/s05` C1 đổi từ dòng 4 sang 2, 4, 7. Giữ nguyên bản ghi gốc.

## Chi phí và lỗi tạm thời

[Tổng hợp broker](broker-summary.json) từ artifact `real-eval-51547787685-1` có 50 lần gửi, 47 hoàn tất khớp đủ 47 mã băm gốc, hai timeout và một lỗi `provider-status`. Các lần thử lại trong cùng lượt đã thành công. Không lưu khóa, nội dung prompt hay log thô.

Broker ghi nhận 55.072 token vào và 4.472 token ra. Theo [chính sách dự phòng](../../../../scripts/evaluation/real-eval-policy.mjs), chi phí tính cho các lần hoàn tất là 64.016 micro-USD. Ba lần lỗi giữ 3 × (8.192 + 2 × 2.048) = 36.864 micro-USD. Tổng 100.880 trên trần 250.000 micro-USD. Chưa đối chiếu với hóa đơn của nhà cung cấp.

## Chấm lại từ thư mục gốc

Hai file dự đoán bên dưới lấy từ artifact của lượt thủ công và đã chấm lại độc lập. Lệnh không gọi model. Để kiểm tra lại cả quá trình sinh dự đoán ngoại tuyến, dùng [hai lệnh Docker](../../../../apps/backend/checker/README.md#pa6-team-and-dev-evaluation).

```bash
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareTeamData, scoreDataset } from "./scripts/evaluation/team-eval.mjs";
const dir = "docs/evidence/pa6-gemini/2026-12-24-main";
const work = mkdtempSync(join(tmpdir(), "pa6-f10-"));
try {
  const team = join(work, "team");
  assert.equal(prepareTeamData(team), 10);
  for (const [path, data] of [[join(dir, "team"), team], [dir, "evaluation/official"]]) {
    const score = scoreDataset(data, join(path, "predictions.jsonl"), join(work, "summary.json"));
    assert.deepEqual(score, JSON.parse(readFileSync(join(path, "summary.json"), "utf8")));
    console.log(score.pairs, score.caught, score.pass);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
JS
```
