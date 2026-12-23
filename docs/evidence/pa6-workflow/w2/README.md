# W2 · Kiểm tra nào đã bắt được lỗi của trợ lý?

[OpenSpec](../../../../openspec/PA6.md) · [Kịch bản 65 giây](../../../../plans/pa6-final-demo/phase-02-llm-workflow.md#w2) · [Trích xuất GitHub ngày 23/12/2026](checks.json)

## W2.1

**Chọn đúng bản demo.** Hai mốc dưới đây dùng để tập. Chỉ trình bày kết quả khi SHA đầy đủ trùng với bản đang chạy. File `checks.json` lưu các trường chọn lọc từ GitHub Actions và Checks, thời gian hoàn tất bước test theo UTC và SHA lấy từ log checkout.

| Bản đã kiểm tra                                            | Job Test                                                                                       | Phạm vi                                                                                                                                                                 |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tag `pa5` · `7786b4dc0fe3719bfe101d5fc580969223755315`     | [151116451292](https://github.com/JakeConal/leetkob/actions/runs/49125579325/job/151116451292) | `npm test` đạt trên bản hợp nhất tạm của PR #93. Job sandbox và model thật đều bỏ qua.                                                                                  |
| `main` sau W1 · `c658cc08a9973471b4ed06fb52946a0855b8628f` | [158279490798](https://github.com/JakeConal/leetkob/actions/runs/51241710827/job/158279490798) | `npm test` và chấm bộ nhóm ngoại tuyến đạt. [Sandbox](https://github.com/JakeConal/leetkob/actions/runs/51241710827/job/158279490646) đạt. Job model thật vẫn tạm dừng. |

**Mở bước checkout.** Ở job trên main, SHA được checkout trùng `c658cc0`. Ở job PR, `head_sha` là `7786b4d` nhưng runner checkout [beb412d](https://github.com/JakeConal/leetkob/commit/beb412dd61107d4333e45c313968128354c102b2). Hai commit cùng cây Git `ddf2ad627a3649d4c7aa5677a1c3a1b4ad7873cb`. Nếu demo tag `pa5`, cần log trực tiếp từ tag để khẳng định đã chạy đúng SHA.

[SonarCloud trên c658cc0](https://github.com/JakeConal/leetkob/runs/158279944886) báo Security Rating on New Code mức E, yêu cầu A. [Bản cha 1f53c57](https://github.com/JakeConal/leetkob/runs/158271684118) cũng gặp lỗi này. Đây là kết quả phân tích tĩnh riêng. Không có bước test đỏ trong hai job trên. Sự cố lịch sử ở W2.2 thuộc PR khác.

Từ bản checkout khớp với SHA ứng dụng, tìm job bằng GitHub CLI và jq. Trong job tìm được, so sánh SHA cuối bước `actions/checkout` với SHA ứng dụng. Nếu thiếu job hoặc SHA khác, lấy log `npm test` của đúng bản trước khi tự chấm. Nếu test đỏ, mở tên test, assertion và giải thích nguyên nhân.

```bash
sha=$(git rev-parse HEAD)
echo "$sha"
gh api "repos/JakeConal/leetkob/commits/$sha/check-runs" --paginate |
  jq -r --arg sha "$sha" '.check_runs[] | select(.head_sha == $sha and .name == "Test") | [.head_sha, .conclusion, .html_url] | @tsv'
```

## W2.2

**Lỗi của trợ lý trong [PR #93](https://github.com/JakeConal/leetkob/pull/93)** · [AI-LOG ghi vai trò của Codex](https://github.com/JakeConal/leetkob/blob/f7ab6d4c86965ae44d0b6aad3db401dfd93a9888/AI-LOG.md#L1144) trong phần tạo tài khoản và chạy tải. [Mục Caught mistake 3](https://github.com/JakeConal/leetkob/blob/f7ab6d4c86965ae44d0b6aad3db401dfd93a9888/AI-LOG.md#L1167-L1170) ghi nhận trợ lý bỏ sót cách phân loại test khi mở rộng bộ kiểm thử. Git và hai lần phân tích cho thấy diễn biến sau.

1. [005402a](https://github.com/JakeConal/leetkob/commit/005402a107c2790a03459ef854c835393a6dfbee) thêm hai test Go và Node. [Cấu hình cũ](https://github.com/JakeConal/leetkob/blob/4d1993c3a77d19ab06c8b3d5386e8b369d87fde1/.sonarcloud.properties#L4-L6) chỉ nhận diện test dưới `apps/*/test/**` và fixture contract.
2. [SonarCloud đỏ tại 4d1993c](https://github.com/JakeConal/leetkob/runs/151001099858) vì mức C thấp hơn A. [Hai cảnh báo đã lưu](checks.json) trỏ tới [Go dòng 54](https://github.com/JakeConal/leetkob/blob/4d1993c3a77d19ab06c8b3d5386e8b369d87fde1/apps/backend/cmd/provision-pa5/credentials_test.go#L48-L59) tạo file tạm quyền `0644` để kiểm tra ứng dụng từ chối đọc, và [Node dòng 323](https://github.com/JakeConal/leetkob/blob/4d1993c3a77d19ab06c8b3d5386e8b369d87fde1/load/load.test.mjs#L318-L324) kiểm tra URL HTTP bị từ chối.
3. [abcce8e](https://github.com/JakeConal/leetkob/commit/abcce8eadbde86213aba41e3d90bf2f74186d15e) chỉ sửa `.sonarcloud.properties`. Thêm `**/*_test.go`, `**/*.test.mjs` và `deploy/test_*.py` vào phạm vi phân tích test. Giữ nguyên hai assertion và các quy tắc. [SonarCloud đạt trên bản sửa](https://github.com/JakeConal/leetkob/runs/151002691750).

Ngày 23/12 chạy lại hai test trên cả hai phiên bản với Node 24.18.0 và Go 1.27.5. Cả bốn lượt đạt. Kiểm tra chuyển từ đỏ sang xanh là **SonarCloud**. Hai test vẫn yêu cầu ứng dụng từ chối đầu vào không hợp lệ.

```bash
set -eo pipefail
out=$(mktemp -d)
for ref in 4d1993c abcce8e; do
  mkdir "$out/$ref"
  git archive "$ref" apps/backend load | tar -x -C "$out/$ref"
  (
    cd "$out/$ref"
    node --test --test-name-pattern='validates eighty distinct accounts' load/load.test.mjs
    cd apps/backend
    go test -count=1 -v -run '^TestAccessFileRefusesSharedOrSymlinkedFiles$' ./cmd/provision-pa5
  )
done
```

## W2.3

**Kiểm tra diff trước khi duyệt.** [AGENTS.md](../../../../AGENTS.md#never) cấm sửa test, ca đánh giá, nhãn và contract chỉ để qua kiểm tra. Với bản sửa ở W2.2, lệnh đầu chỉ in `M .sonarcloud.properties`. Lệnh sau cho thấy các mẫu phân loại mới. Nếu diff có test hoặc cấu hình kiểm tra, mở từng thay đổi và đối chiếu điều kiện mong đợi với yêu cầu gốc, kể cả khi CI xanh.

```sh
git diff --name-status 4d1993c abcce8e
git show abcce8e -- .sonarcloud.properties
```

**Kiểm tra bằng CI.** [Job Test](../../../../.github/workflows/quality.yml#L117-L119) gọi [npm test](../../../../package.json#L23). [Bộ kiểm tra](../../../../scripts/evaluation/sources.mjs#L25-L36) đối chiếu danh sách và SHA-256 của từng file với [manifest](../../../../evaluation/official-source.json). [Test hồi quy](../../../../scripts/evaluation/sources.test.mjs#L84-L97) kiểm tra trường hợp thiếu, thêm hoặc đổi nội dung file.

Ngày 23/12, cả 128 file gốc và 4 test đều đạt. Thêm một dòng trống vào **bản sao tạm** của `labels.jsonl` khiến lệnh thoát 1 với `SHA-256 mismatch: labels.jsonl`. Thử nghiệm này chỉ chứng minh cơ chế bảo vệ dữ liệu official. Các test ứng dụng, manifest và chính bộ kiểm tra vẫn cần được xem trong diff.

```bash
set -eo pipefail
out=$(mktemp -d)
git archive c658cc0 evaluation/official evaluation/official-source.json \
  scripts/evaluation/sources.mjs scripts/evaluation/sources.test.mjs | tar -x -C "$out"
(
  cd "$out"
  node scripts/evaluation/sources.mjs verify evaluation/official
  node --test scripts/evaluation/sources.test.mjs
  printf '\n' >> evaluation/official/labels.jsonl
  rc=0
  node scripts/evaluation/sources.mjs verify evaluation/official >rejected.log 2>&1 || rc=$?
  test "$rc" -eq 1
  grep -Fx 'Error: SHA-256 mismatch: labels.jsonl' rejected.log
)
```
