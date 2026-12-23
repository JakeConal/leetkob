# W3 · Hướng dẫn nào đã ngăn nhóm ghi sai bằng chứng?

[OpenSpec](../../../../openspec/PA6.md) · [Kịch bản 40 giây](../../../../plans/pa6-final-demo/phase-02-llm-workflow.md#w3) · [Dữ liệu đối chiếu](format.json)

## W3.1

Mở [AGENTS.md](../../../../AGENTS.md#stack-and-local-entry-points) từ gốc repo. Khi làm PA#6, chọn đúng môi trường trước khi sửa hoặc chạy test.

| Cách chạy                                                     | Phạm vi                                                                     |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [Docker Compose](../../../../compose.yaml#L127-L140)          | Trình duyệt mở cổng 3000. Web gọi Go API qua `api:8080` trong mạng Compose. |
| [npm run dev:local](../../../../scripts/run-local.sh#L45-L47) | Web 3000, Go API 8080, PostgreSQL 5545 theo mặc định.                       |
| [npm run dev](../../../../scripts/dev.mjs)                    | Bản tương thích PA#2 dùng web 3000 và NestJS 3001.                          |

Chỉ ra [quy tắc công bố điểm](../../../../AGENTS.md#never), [lệnh kiểm tra](../../../../AGENTS.md#commands) và [các file cần đối chiếu](../../../../AGENTS.md#review-and-evidence). Kiểm tra riêng thay đổi trong test, contract, dữ liệu và mã xác minh.

## W3.2

**Sự cố phát hiện khi làm W2.** [Hồ sơ tại 3ef55b4](https://github.com/JakeConal/leetkob/blob/3ef55b4c1060db97204c9ebfe534c0460d5b9626/docs/evidence/pa6-workflow/w2/README.md#L9-L14) ghi nhận [job Test của PR #93](https://github.com/JakeConal/leetkob/actions/runs/49125579325/job/151116451292) có `head_sha` trùng tag `pa5` (`7786b4d`). Runner thực tế checkout `beb412d`. Hai commit có cùng cây Git. Nếu chỉ đọc thông tin đầu PR, nhóm sẽ gán kết quả cho sai commit.

**Sửa hướng dẫn.** [Commit fb70c15](https://github.com/JakeConal/leetkob/commit/fb70c158b507d18c08ed26258d79f169b8e9951f) chỉ sửa `AGENTS.md`. [Dòng 44](https://github.com/JakeConal/leetkob/blob/fb70c158b507d18c08ed26258d79f169b8e9951f/AGENTS.md#L44) yêu cầu so sánh SHA đầy đủ trong log checkout với phiên bản cần kiểm tra. Khi lệch SHA, lưu cả hai và tìm lượt chạy khớp hoặc kiểm tra lại đúng phiên bản.

## W3.3

**Áp dụng ngay trên [PR #123](https://github.com/JakeConal/leetkob/pull/123).** Ngày 23/12/2026, sau khi commit hướng dẫn, Codex dùng dòng 44 để kiểm tra [job Format đầu tiên](https://github.com/JakeConal/leetkob/actions/runs/51245806927/job/158292991605). Trong bước `Run actions/checkout@v5`, mở cuối log để đối chiếu với [trích xuất đã lưu](format.json).

| Nguồn                        | SHA                                        | Kết luận                                                                       |
| ---------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------ |
| `head_sha` của job           | `fb70c158b507d18c08ed26258d79f169b8e9951f` | Bản hướng dẫn cần kiểm tra                                                     |
| Checkout trên GitHub         | `e3c53e7253c48ebb632be805b616cc600aac0d0e` | Format đạt trên bản hợp nhất tạm lúc 11:19:53 UTC+7                            |
| Bản trích bằng `git archive` | `fb70c158b507d18c08ed26258d79f169b8e9951f` | Chạy lại `npm run format:check` cục bộ lúc 11:20:00–11:20:03 UTC+7, mã thoát 0 |

**Quyết định thay đổi vì hướng dẫn** · Dù hai commit có cùng cây Git, chỉ ghi kết quả CI cho `e3c53e7`. Dùng lần chạy cục bộ để xác nhận định dạng tại `fb70c15`. Kết luận này chỉ bao gồm Prettier và gofmt, không chứng minh toàn bộ test hay bản triển khai.

Chạy lại từ gốc repo đã cài dependency với Go 1.27.5. Thư mục tạm chỉ dùng lại `node_modules` của máy hiện tại.

```bash
set -eo pipefail
git show fb70c15 -- AGENTS.md
out=$(mktemp -d)
git archive fb70c15 | tar -x -C "$out"
ln -s "$PWD/node_modules" "$out/node_modules"
(cd "$out" && npm run format:check)
```

## Nếu được hỏi thêm về quy tắc nghiệp vụ

[Quyết định D11](https://github.com/JakeConal/leetkob/blob/3d2d131ce1c2439ba5f29edecdbfc948d1ec990f/AI-LOG.md#L83-L88) ghi nhận ứng dụng ban đầu thiếu điều kiện hạn nộp của FAQ-12. [Test tại a307bb7](https://github.com/JakeConal/leetkob/blob/a307bb729939cc9ed9ae43d748ba3d0931f79cfc/apps/api/test/domain/publication-service.test.ts#L119-L142) yêu cầu trả `lab-still-open` trước khi xét hàng đợi. [d03e4c7](https://github.com/JakeConal/leetkob/commit/d03e4c786bc1b14fc4fd65ebfec352cf2cd3aa28) sửa dịch vụ. [3d2d131](https://github.com/JakeConal/leetkob/commit/3d2d131ce1c2439ba5f29edecdbfc948d1ec990f) thêm quy tắc cấm công bố điểm trước hạn vào hướng dẫn.

Ngày 23/12, chạy lại hai test deadline trên Node 24.18.0. Trước bản sửa, test thứ tự kiểm tra nhận `reviews-pending` thay vì `lab-still-open`. Sau bản sửa cả hai đạt với cùng test. Hai ca tương thích Go tại `b77ad59` cũng đạt. [Bản PostgreSQL](https://github.com/JakeConal/leetkob/blob/9a9c093c0cfef7361cb7596506c91238b8c8093e/apps/backend/internal/adapters/postgres/publication.go#L52-L54) giữ điều kiện này. Lịch sử cho thấy quy tắc được duy trì, chưa xác nhận người viết Go đã đọc dòng nào. Dùng trường hợp checkout ở trên để giải thích tác động trực tiếp.

```bash
set -eo pipefail
out=$(mktemp -d)
git diff --exit-code a307bb7 d03e4c7 -- apps/api/test
for ref in a307bb7 d03e4c7; do
  mkdir "$out/$ref"
  git archive "$ref" apps/api | tar -x -C "$out/$ref"
  ln -s "$PWD/node_modules" "$out/$ref/node_modules"
  rc=0
  (cd "$out/$ref/apps/api" && node --import tsx --test --test-name-pattern=deadline test/domain/publication-service.test.ts) > "$out/$ref.log" 2>&1 || rc=$?
  if [[ "$ref" == a307bb7 ]]; then
    test "$rc" = 1
    grep -E 'reviews-pending|lab-still-open' "$out/$ref.log"
  else
    test "$rc" = 0
    cat "$out/$ref.log"
  fi
done
git archive b77ad59 apps/backend docs/contract/fixtures | tar -x -C "$out"
(cd "$out/apps/backend" && go test -count=1 -race -v -run '^TestPublicationScenarios$/deadline' ./internal/compatpub)
```
