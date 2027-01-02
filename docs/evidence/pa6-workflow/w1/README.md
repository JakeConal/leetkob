# W1 · Sửa cách xét từng ràng buộc và xử lý timeout

[OpenSpec](../../../../openspec/PA6.md) · [Kịch bản 95 giây](../../../../plans/pa6-final-demo/phase-02-llm-workflow.md#w1) · [PR #99](https://github.com/JakeConal/leetkob/pull/99)

Ngày 22/12/2026, checker trừ oan hai lần trên bộ dev. Nhóm yêu cầu Codex sửa prompt, xử lý timeout và chạy lại cùng 102 cặp. Hồ sơ này được lập ngày 23/12 từ yêu cầu trong cuộc trao đổi, Git và hai lượt chạy riêng. [Kết quả F10 trên main](../../pa6-gemini/2026-12-22-main/README.md) thuộc lượt khác.

## W1.1

Yêu cầu gốc được trích lại ngày 23/12, sau khi đã có kết quả lượt đầu.

> cải thiện prompt và xử lý lỗi timeout rồi chạy lại 102 cặp đi. Tôi nghĩ gemini review thì chắc gì đảm bảo đúng, tại nó đâu có hiểu context toàn bộ

- **Việc được giao** · Sửa hai vấn đề và chạy lại đủ 102 cặp. [Scorer](../../pa6-gemini/2026-12-22/summary.json) đã có ngưỡng trừ oan bằng 0, recall ít nhất 90% và unsure tối đa 20%. Kiểm tra riêng số cặp thiếu.
- **Giới hạn có từ trước** · [AGENTS.md tại b52f7ab](https://github.com/JakeConal/leetkob/blob/b52f7ab05206d369a287b43a11daa9359bc987d2/AGENTS.md#L31-L32) cấm sửa test, ca đánh giá, nhãn hoặc contract chỉ để qua kiểm tra và cấm gọi model thật trong unit test hay contract test.
- **Phần thiếu** · Yêu cầu không liệt kê file được phép sửa. Ba file dưới đây là phạm vi thực tế sau khi làm. Không dùng chúng để tự nhận đủ điểm brief.

## W1.2

| Mốc                                                                                             | Cách kiểm tra                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [b52f7ab](https://github.com/JakeConal/leetkob/commit/b52f7ab05206d369a287b43a11daa9359bc987d2) | Mã chạy trước yêu cầu sửa. [e5442e8](https://github.com/JakeConal/leetkob/commit/e5442e889d9f8a983ded652859ee28aad2b910ab) chỉ thêm workflow thử trên mã này.                                                    |
| [dcb491b](https://github.com/JakeConal/leetkob/commit/dcb491bf742f23ece7c1e5e37cf1623396d4d7fb) | Lưu bằng chứng lượt đầu và cập nhật tài liệu. Mã ứng dụng giống `b52f7ab`. Đây là cha trực tiếp của bản sửa.                                                                                                     |
| [c7b226f](https://github.com/JakeConal/leetkob/commit/c7b226fcfeb1dd30c73f10945a874c658cdb2b36) | Sửa `semantic/types.go`, `broker/broker.go` và thêm `broker/attempt_timeout_test.go`. [9ce0155](https://github.com/JakeConal/leetkob/commit/9ce0155969d505a97ce478999ba38b0f8ae3e619) chỉ thêm workflow thử lại. |

Dùng lệnh sau từ gốc repo. Lệnh đầu liệt kê ba file, lệnh thứ hai phải trống và lệnh cuối mở bản sửa. Hai commit `dcb491b` và `c7b226f` cùng ghi 15:47:14 UTC+7. Thứ tự cha–con xác định diff, còn thời điểm giao việc chính xác và tác giả từng dòng không thể suy ra từ Git.

```sh
git diff --name-status b52f7ab c7b226f -- apps
git diff b52f7ab c7b226f -- evaluation/official scripts/evaluation
git show c7b226f -- apps/backend/internal
```

## W1.3

| Bước chấm 102 cặp                                                                                                                                      | Trừ oan | Bắt đúng | Unsure | Thiếu | Scorer    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------: | -------: | -----: | ----: | --------- |
| [Lượt đầu](https://github.com/JakeConal/leetkob/actions/runs/51009705286/job/157482599750) · [b52f7ab](../../pa6-gemini/2026-12-22/summary.json)       |       2 |    32/37 |      8 |     0 | Không đạt |
| [Sau sửa](https://github.com/JakeConal/leetkob/actions/runs/51014679652/job/157499362004) · [c7b226f](../../pa6-gemini/2026-12-22-retest/summary.json) |       0 |    37/37 |      0 |     0 | Đạt       |

[Nhóm yêu cầu 32](../../pa6-gemini/2026-12-22-retest/attempts.json#L250-L258) timeout sau 35.006 ms rồi hoàn tất trong 903 ms ở lần kế tiếp. Không gán nhóm này cho một bài cụ thể. [Lượt sau](../../pa6-gemini/2026-12-22-retest/README.md) cũng giảm mức dự phòng token đầu vào và không gặp HTTP 503. Hai lần đo trên dev chưa tách được tác động riêng của prompt hoặc dự báo độ chính xác trên bài mới.

Ngày 23/12, kiểm tra ngoại tuyến xác nhận 128 file gốc và chấm lại hai bộ dự đoán đã lưu. Mã thoát lần lượt là 1 và 0, cả hai JSON khớp sau khi chuẩn hóa thứ tự khóa. Có thể chạy lại từ gốc repo bằng Bash với Node, jq và Go 1.27.5.

```bash
set -eo pipefail
out=$(mktemp -d)
node scripts/evaluation/sources.mjs verify evaluation/official
for trial in 2026-12-22 2026-12-22-retest; do
  dir=docs/evidence/pa6-gemini/$trial
  rc=0
  node evaluation/official/eval.mjs --data evaluation/official \
    --predictions "$dir/predictions.jsonl" --json "$out/$trial.json" > "$out/$trial.log" || rc=$?
  echo "$trial exit $rc"
  if [[ "$trial" == 2026-12-22 ]]; then test "$rc" = 1; else test "$rc" = 0; fi
  diff -u <(jq -S . "$out/$trial.json") <(jq -S . "$dir/summary.json")
done
git archive c7b226f apps/backend | tar -x -C "$out"
(cd "$out/apps/backend" && go test -count=1 -race -v ./internal/broker -run 'Test(Stalled|EarlyTransportTimeout)')
```

Ba [test dùng đồng hồ ảo](https://github.com/JakeConal/leetkob/blob/c7b226fcfeb1dd30c73f10945a874c658cdb2b36/apps/backend/internal/broker/attempt_timeout_test.go#L12-L86) cùng ba trường hợp con đều đạt. Chúng kiểm tra phục hồi, giới hạn thời gian và ngân sách mà không gửi yêu cầu tới Gemini.

## W1.4

**Quyết định của người giao việc** · Sau lượt đầu, người giao việc nghi ngờ khả năng hiểu ngữ cảnh của Gemini và yêu cầu sửa cả prompt lẫn cách xử lý timeout trước khi đo lại. Codex triển khai [bản sửa](https://github.com/JakeConal/leetkob/commit/c7b226fcfeb1dd30c73f10945a874c658cdb2b36). Không có bằng chứng một thành viên tự viết bản vá hoặc tự chọn ngưỡng 35 giây.

- **Một lỗi có thể chỉ ngay trên màn hình** · Với [reverse-words/s04](../../../../evaluation/official/solutions/reverse-words/s04.cpp#L5-L8), dòng 5 khai báo chuỗi, dòng 7 đọc vào chuỗi, dòng 8 đảo tại chỗ. [C1 cấm hàm reverse, C2 cấm bộ đệm thứ hai](../../../../evaluation/official/problems/reverse-words/constraints.json). [Lượt đầu](../../pa6-gemini/2026-12-22/predictions.jsonl#L76) viện dẫn dòng 5 và 7 để kết luận vi phạm C2. [Prompt sửa](https://github.com/JakeConal/leetkob/blob/c7b226fcfeb1dd30c73f10945a874c658cdb2b36/apps/backend/internal/semantic/types.go#L24-L34) yêu cầu xét độc lập và tìm bằng chứng ngược. [Lượt sau](../../pa6-gemini/2026-12-22-retest/predictions.jsonl#L76) trả pass cho C2.
- **Một thay đổi trong broker** · [Bản trước](https://github.com/JakeConal/leetkob/blob/b52f7ab05206d369a287b43a11daa9359bc987d2/apps/backend/internal/broker/broker.go#L267-L270) có thể tiêu hết thời gian ngay lần gọi đầu. [Bản sửa](https://github.com/JakeConal/leetkob/blob/c7b226fcfeb1dd30c73f10945a874c658cdb2b36/apps/backend/internal/broker/broker.go#L286-L293) giới hạn lần đầu ở 35 giây khi đủ thời gian cho hai lần gọi và khoảng nghỉ. [Lần thử lại](https://github.com/JakeConal/leetkob/blob/c7b226fcfeb1dd30c73f10945a874c658cdb2b36/apps/backend/internal/broker/broker.go#L230-L235) vẫn chịu hạn chung và phải giữ thêm ngân sách.

## W1.5

Mở [nhật ký gốc tại e0a3a20](https://github.com/JakeConal/leetkob/blob/e0a3a20c2a03d92b45123229d38fdf926b0ec70f/AI-LOG.md#L1256-L1261) để đối chiếu yêu cầu, bản sửa và kết quả. [Mục Changed bổ sung ngày 23/12](../../../../AI-LOG.md#2026-12-23--pa6-w1) ghi rõ vai trò và giới hạn của bằng chứng.
