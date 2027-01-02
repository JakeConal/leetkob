# PA#6 · Chuyển phiên bản và phục hồi

Áp dụng cho lần chuyển từ [PA#5](../PA5.md#how-the-deployment-is-made) sang một SHA đã duyệt trên main. Giữ nguyên PA#5 **đến hết 22:00 ngày 30/12/2026, giờ Việt Nam**. Sau mốc này vẫn cần chủ dự án duyệt riêng thời gian bảo trì và SHA triển khai. Gọi model có phí và phục hồi dữ liệu thật là hai quyết định riêng. Không có lệnh nào dưới đây tự chạy khi merge.

## 1. Thử trước trên máy cục bộ

Cần Bash, Docker với socket cục bộ, Git đủ lịch sử và tag, OpenSSL, `sha256sum`. Dùng checkout sạch. Script lấy mã từ **commit**, bỏ qua file đang sửa. Chỉ `drill` tạo và dọn hai database tạm cùng các API và image của lượt thử. Không trỏ test vào VM.

```bash
git fetch origin --prune --tags
git rev-parse HEAD
bash deploy/pa6-recovery.sh plan
bash deploy/pa6-recovery.sh drill
node --test scripts/pa6/recovery.test.mjs
```

[Plan và drill](pa6-recovery.sh) kiểm tra tương thích với PA#5, khôi phục vào PostgreSQL riêng và chạy API PA#5 → PA#6 → PA#5. Nếu schema, Compose hoặc đầu vào image C++ thay đổi, dừng để xét lại kế hoạch. Chạy [E2E](../scripts/LOCAL.md#pa6-offline-e2e) và đối chiếu log checkout của Test, Sandbox attacks và [F10](../evaluation/README.md#offline-dev-regression) với SHA được chọn. Lưu cả SHA có kết quả Gemini nếu khác.

## 2. Chuẩn bị trên host sau khi được duyệt

Các đoạn Bash còn lại chỉ dành cho người vận hành trên `vm-leetkob-pa3` trong `jenkins_group`. Dùng một phiên root bảo mật, tắt shell tracing, giữ khóa bảo trì đến khi hoàn tất. Không chuyển file bí mật vào checkout. Không in `docker compose config`, biến môi trường, bản dump hoặc log chưa lọc. Kiểm tra đồng hồ UTC, dung lượng đĩa cho cả hai bộ image, bản dump và **một bản sao database đầy đủ**, RAM cho PostgreSQL tạm, tình trạng sao lưu riêng và đường vào quản trị khi HTTPS đóng.

Đặt `REV` bằng SHA main 40 ký tự đã duyệt. Chuẩn bị checkout đầy đủ tại `/opt/leetkob-releases/$REV` bằng clone repo công khai và `git checkout --detach "$REV"`. Kiểm tra sẵn Node.js 22.13+, Git, jq, curl, OpenSSL, sha256sum, flock và Docker Compose v2. Dùng checkout không có file riêng tư hoặc file thừa trong build context. Đoạn này xác nhận tag, SHA, trạng thái Git và các file ngoài Git. Nếu có overlay bổ sung như mail, nhiều worker, Caddy chạy ngoài Compose hoặc cổng khác mặc định, dừng để đối chiếu cấu hình thực tế trước khi dùng các lệnh chuyển phiên bản.

```bash
set -euo pipefail
set +x
umask 077
unset DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH BUILDX_BUILDER BUILDKIT_HOST
export DOCKER_HOST=unix:///var/run/docker.sock
test "$(hostname -s)" = vm-leetkob-pa3
test "$(id -u)" = 0
test "$(date -u +%Y%m%d%H%M%S)" -gt 20261230150000
exec 9>/run/lock/leetkob-release.lock
flock -n 9
[[ ${REV:?Set the approved main SHA} =~ ^[a-f0-9]{40}$ ]]
BASE=/opt/leetkob-releases
OLD=7786b4dc0fe3719bfe101d5fc580969223755315
cd "$BASE/$REV"
test "$(git rev-parse HEAD)" = "$REV"
test "$REV" != "$OLD"
test -z "$(git status --porcelain)"
git merge-base --is-ancestor "$REV" origin/main
bash deploy/pa6-recovery.sh plan
PREVIOUS="$BASE/release-${OLD:0:7}.yml"
NEXT="$BASE/release-$REV.yml"
MODEL="$BASE/model-deepseek.yml"
test -f "$PREVIOUS"
test -f "$MODEL"
test -f /etc/leetkob/deploy.env
test -f /etc/leetkob/model-token
test -d "$BASE/$OLD"
node scripts/pa6/preflight.mjs --pa5 --host
```

Giữ toàn bộ cấu hình PA#5 và thêm một file chỉ đổi ba image. Luôn đặt DeepSeek cuối cùng vì [overlay model](docker-compose.model.yml) mặc định dùng NIM. Không dùng `up` với riêng file cơ sở. Tách lệnh PA#5 và PA#6 để rollback dùng lại đúng checkout và file cũ. Có thể khai báo lại các hàm này trong phiên khôi phục với cùng biến và khóa bảo trì.

```bash
old_stack() {
  docker compose -p leetkob --env-file /etc/leetkob/deploy.env \
    -f "$BASE/$OLD/deploy/docker-compose.yml" -f "$BASE/$OLD/deploy/docker-compose.model.yml" \
    -f "$PREVIOUS" -f "$MODEL" "$@"
}
new_stack() {
  docker compose -p leetkob --env-file /etc/leetkob/deploy.env \
    -f "$BASE/$REV/deploy/docker-compose.yml" -f "$BASE/$REV/deploy/docker-compose.model.yml" \
    -f "$PREVIOUS" -f "$NEXT" -f "$MODEL" "$@"
}
queue_empty() {
  local count
  count=$(docker exec -i leetkob-postgres-1 sh -ec \
    'psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT count(*) FROM jobs WHERE state IN ('pending','leased');
SQL
  ) || return 1
  [[ $count == 0 ]]
}
activate() {
  "$1" up -d --no-build --pull never --no-deps --wait --wait-timeout 150 api worker web
  curl -fsS --max-time 10 http://127.0.0.1:8080/healthz | grep -q '"status":"ok"'
  test "$(curl -fsS --max-time 10 http://127.0.0.1:3000/version | jq -er .commit)" = "$2"
  for service in api worker web; do
    test "$(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "leetkob-$service-1")" = "$2"
  done
  test "$(docker exec leetkob-worker-1 sh -ec '
    test "$MODEL_OFF" = 0 && test "$WORKER_ISOLATED_ANALYZER" = 1 &&
    test "$MODEL_NAME" = deepseek-flash &&
    test "$MODEL_URL" = https://api.deepseek.com/chat/completions && echo ok')" = ok
}
```

Trước khi dừng dịch vụ, xác nhận tag PA#5 trỏ đúng image ID đang chạy. Giữ nguyên tag, volume PostgreSQL, Caddy và model audit. Không chạy prune. Build tuần tự để hạn chế áp lực RAM. Mỗi tag mới chỉ được tạo một lần. Nếu còn file hoặc image từ lần trước, kiểm tra nguyên nhân trước khi tiếp tục.

```bash
old_stack config --quiet
test "$(old_stack --profile public ps -q caddy)" != ""
test ! -e "$NEXT"
test ! -L "$NEXT"
for service in api worker web; do
  running=$(docker inspect --format '{{.Image}}' "leetkob-$service-1")
  previous=$(docker image inspect --format '{{.Id}}' "leetkob-pa5-$service:${OLD:0:7}")
  test "$running" = "$previous"
done
for service in api worker web analyzer; do
  if docker image inspect "leetkob-pa6-$service:$REV" >/dev/null 2>&1; then exit 1; fi
done
LABEL="org.opencontainers.image.revision=$REV"
docker build --label "$LABEL" -f deploy/Dockerfile.backend -t "leetkob-pa6-api:$REV" .
docker build --label "$LABEL" -f deploy/Dockerfile.worker -t "leetkob-pa6-worker:$REV" .
docker build --label "$LABEL" -f deploy/Dockerfile.web --build-arg PA3_API_ORIGIN=http://api:8080 \
  --build-arg "LEETKOB_COMMIT=$REV" -t "leetkob-pa6-web:$REV" .
docker build --label "$LABEL" --target local-analyzer -f apps/backend/checker/Dockerfile \
  -t "leetkob-pa6-analyzer:$REV" apps/backend
for service in api worker web analyzer; do
  test "$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "leetkob-pa6-$service:$REV")" = "$REV"
done
(set -C; cat > "$NEXT" <<YAML
services:
  api:
    image: leetkob-pa6-api:$REV
  worker:
    image: leetkob-pa6-worker:$REV
  web:
    image: leetkob-pa6-web:$REV
YAML
)
new_stack config --quiet
```

## 3. Đóng ghi, sao lưu và chuyển phiên bản

Xác nhận không có kỳ chấm, lab đang mở hoặc hạn nộp sắp đến. Thông báo bảo trì theo quy trình của nhóm. Xác nhận Caddy của dự án là đường công khai duy nhất, không còn tác vụ quản trị hoặc mail ghi vào DB. Nếu chưa có thư mục backup, tạo riêng bằng `install -d -m 0700 /etc/leetkob/backups` với chủ sở hữu root. Kiểm tra trước quyền, dung lượng và phạm vi sao lưu.

```bash
queue_empty
old_stack --profile public stop caddy
old_stack stop web api
queue_empty
old_stack stop worker
bash deploy/pa6-recovery.sh backup-pa5
```

Nếu queue có việc mới, giữ worker chạy cho đến khi hết hoặc mở lại PA#5. Nếu bất kỳ lệnh nào lỗi, dừng chuyển phiên bản. Trước khi đổi tag, khởi động lại các container cũ bằng `old_stack start api worker web`, xác nhận sức khỏe nội bộ rồi `old_stack --profile public start caddy` và kiểm tra `--pa5 --host`. Không xóa job và không bỏ qua bước xác minh.

Chỉ tiếp tục với đúng thư mục vừa được script báo thành công. Đặt `SNAP` bằng đường dẫn đó. Bản dump có dữ liệu riêng tư. Giữ bản sao bảo mật ngoài đĩa VM theo chính sách của chủ dự án và kiểm tra checksum ở đích trước khi chuyển. Dump một database không bao gồm đăng nhập cấp cluster, cấu hình bí mật, TLS hay volume model audit. Xác nhận có cách khôi phục riêng các thành phần này.

```bash
[[ ${SNAP:?Use the verified snapshot directory} =~ ^/etc/leetkob/backups/pa5-[0-9]{8}T[0-9]{6}Z$ ]]
test "$(cat "$SNAP/VERIFIED")" = "$OLD"
(cd "$SNAP" && sha256sum -c SHA256SUMS)
docker image inspect -f '{{.Id}}' leetkob-local-analyzer:pa3 > "$SNAP/analyzer.id"
docker image inspect -f '{{.Id}}' leetkob-cpp17:pa3 > "$SNAP/cpp17.id"
docker image tag "$(cat "$SNAP/analyzer.id")" "leetkob-rollback-analyzer:$REV"
docker image tag "$(cat "$SNAP/cpp17.id")" "leetkob-rollback-cpp17:$REV"
```

Worker gọi hai tag cố định. Chỉ thay tag khi đã dừng worker. Chạy lại [kiểm tra sandbox M1–M9 và parser](../.github/workflows/quality.yml) trên host đã được phép, với môi trường sạch, không có khóa và không chạy test tích hợp vào DB thật. Quy trình kiểm tra có thể build lại tag C++ nên đã lưu ID cũ. Nếu thiếu công cụ hoặc kiểm tra lỗi, quay lại bản cũ. Khi đạt, kiểm tra lại tag analyzer và kích hoạt bản mới.

```bash
docker image tag "leetkob-pa6-analyzer:$REV" leetkob-local-analyzer:pa3
activate new_stack "$REV"
new_stack --profile public start caddy
node scripts/pa6/preflight.mjs --host
```

Đối chiếu `/version` công khai, SHA trên máy demo và log Test. Ghi giờ UTC, hai SHA, các kết quả và người duyệt. Caddy mở lại đồng nghĩa với việc người dùng có thể ghi dữ liệu. Giữ thông báo bảo trì đến khi kiểm tra xong, theo dõi mọi bài nộp mới và đóng lại ngay nếu preflight lỗi. [Thử sáu phiên, job và trace](../plans/pa6-final-demo/phase-04-demo-rehearsal.md#preflight) trong phạm vi được duyệt. Preflight không xác nhận một lượt DeepSeek thật.

## 4. Quay lại ứng dụng PA#5

Thực hiện nếu quá thời gian chờ, sai phiên bản, mất quyền truy cập, worker sai cấu hình, lỗi sandbox hoặc không qua luồng chính. Không dùng bản dump để hoàn tác một lần đổi image. Khi vừa chuyển dở, xác định container thực tế bằng nhãn Compose trước khi tiếp tục. Nếu có ghi mới, đối chiếu tính tương thích của dữ liệu và xử lý queue trước khi quay lại. Dừng nếu không xác định được trạng thái hoặc nghi ngờ hỏng dữ liệu.

```bash
new_stack --profile public stop caddy
new_stack stop web api
queue_empty
new_stack stop worker
docker image tag "$(cat "$SNAP/analyzer.id")" leetkob-local-analyzer:pa3
docker image tag "$(cat "$SNAP/cpp17.id")" leetkob-cpp17:pa3
activate old_stack "$OLD"
old_stack --profile public start caddy
node scripts/pa6/preflight.mjs --pa5 --host
```

Nếu không còn phiên shell ban đầu, lấy lại khóa bảo trì, đối chiếu chính xác `REV`, `SNAP`, hai checkout và các file overlay đã dùng, rồi khai báo lại hàm ở mục 2. Không chạy lại bước build hay ghi đè các ID cũ. Nếu worker lỗi khi còn job, giữ nguyên dữ liệu và xử lý theo [runbook phục hồi job](RECOVERY.md) trước khi tiếp tục. Không chạy hai thế hệ worker cùng lúc. Kiểm tra số bài, điểm đã công bố và quyền TA bằng giao diện được phép. Ghi kết quả rollback và mọi lần gọi model đang dở. Giữ cả hai checkout, image, bản sao và nhật ký riêng đến khi chủ dự án xác nhận kết thúc.

## 5. Khi nghi ngờ hỏng dữ liệu

Đóng ghi, giữ nguyên volume gốc và chụp thêm bản sao sự cố ở vị trí khác. Không dùng `down -v`, `pg_restore --clean` hoặc phục hồi đè. Xác minh chữ ký nguồn lưu trữ hoặc checksum đã lưu riêng, kiểm tra mốc backup, ước lượng số bản ghi phát sinh và báo chủ dự án về khoảng dữ liệu có thể mất.

Sau khi được duyệt riêng, dùng PostgreSQL cùng phiên bản trong môi trường cách ly mới, tạo đúng owner và các role cần cho ACL từ nguồn quản trị được phép. Khôi phục bằng `pg_restore --exit-on-error --single-transaction` vào DB trống như [bước xác minh](pa6-recovery.sh). Đối chiếu migration, số dòng, quyền worker, bài nộp sau mốc backup, điểm, phúc khảo và ngân sách. Không tự gửi lại model hay mở lại job đã hoàn tất. Chỉ chuyển kết nối sau khi thống nhất xử lý phần chênh lệch, kiểm tra đăng nhập và được chủ dự án duyệt. Giữ nguyên DB ban đầu để quay lại nếu kiểm tra thất bại.
