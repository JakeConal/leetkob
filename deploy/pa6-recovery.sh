#!/usr/bin/env bash
# All modes are explicit. No live restore or cutover.
set -euo pipefail
umask 077
unset DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH BUILDX_BUILDER BUILDKIT_HOST
export DOCKER_HOST=unix:///var/run/docker.sock
cd "$(dirname "$0")/.."
pa5=7786b4dc0fe3719bfe101d5fc580969223755315
pg_image=postgres@sha256:eb63372c1e05c755f55fa30cbd07aecc443676fc6c0fa90b9002d01537841e1a
fail() { echo "STOP: $*" >&2; exit 1; }
engine() { docker "$@"; }
plan() {
  [[ $(git rev-parse 'refs/tags/pa5^{commit}') == "$pa5" ]] || fail "Unexpected PA5 tag"
  candidate=$(git rev-parse HEAD)
  [[ $candidate =~ ^[0-9a-f]{40}$ ]] || fail "Expected full candidate SHA"
  git merge-base --is-ancestor "$pa5" "$candidate" || fail "Need full history from PA5"
  git diff --quiet "$pa5" "$candidate" -- apps/backend/db deploy/docker-compose{,.model}.yml \
    apps/backend/sandbox/cpp17 || fail "Schema, Compose or sandbox image changed. Review compatibility first"
  printf 'PA5 %s\nCandidate %s\n' "$pa5" "$candidate"
}

# Only IDs returned by our own docker run calls are eligible for cleanup.
api_id= scratch_id= drill_id= work= old_image= new_image=
cleanup() {
  local rc=$? id
  trap - EXIT
  for id in "$api_id" "$scratch_id" "$drill_id"; do
    if [[ -n $id ]]; then
      engine rm -fv "$id" >/dev/null || rc=1
    fi
  done
  for id in "$old_image" "$new_image"; do
    if [[ -n $id ]]; then
      engine image rm "$id" >/dev/null || rc=1
    fi
  done
  if [[ -n $work ]]; then rm -rf -- "$work"; fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# A new anonymous volume, no published ports or host mounts, no external network.
new_database() {
  POSTGRES_PASSWORD="$temporary" engine run -d --network none --memory 512m \
    -e POSTGRES_USER="$owner" -e POSTGRES_DB="$database" -e POSTGRES_PASSWORD "$pg_image"
}
sql() {
  engine exec -i "$1" psql -XqAt -v ON_ERROR_STOP=1 -U "$owner" -d "$database"
}
ready() {
  local i
  for ((i=0;i<60;i++)); do
    # TCP only becomes available when the image has completed first-run initialization.
    if engine exec "$1" pg_isready -q -h 127.0.0.1 -U "$owner" -d "$database"; then return; fi
    sleep 1
  done
  fail "Temporary PostgreSQL did not start"
}
busy_count() {
  sql "$1" <<'SQL'
SELECT (SELECT count(*) FROM jobs WHERE state IN ('pending','leased')) +
       (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()
          AND backend_type='client backend' AND pid <> pg_backend_pid());
SQL
}
inventory() {
  sql "$1" <<'SQL'
SELECT string_agg(version, ',' ORDER BY version) FROM schema_migrations;
SELECT has_table_privilege('leetkob_worker','public.jobs','SELECT'),
       has_column_privilege('leetkob_worker','public.jobs','state','UPDATE'),
       has_table_privilege('leetkob_worker','public.published_grades','INSERT');
SELECT format('SELECT %L, count(*) FROM public.%I',tablename,tablename)
FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec
SQL
}
check_inventory() {
  [[ $(head -1 "$1") == 001_init,004_appeals,005_telemetry,006_operations ]] || fail "Migration mismatch"
  [[ $(sed -n '2p' "$1") == 't|t|f' ]] || fail "Unexpected worker grants"
}
checksum_ok() { (cd "$1" && sha256sum -c SHA256SUMS >/dev/null 2>&1); }
snapshot() {
  local source=$1 out=$2
  [[ $(busy_count "$source") == 0 ]] || fail "Drain jobs and disconnect other clients first"
  mkdir -m 700 "$out"
  inventory "$source" > "$out/counts"
  check_inventory "$out/counts"
  engine exec "$source" pg_dump -Fc -U "$owner" -d "$database" > "$out/database.dump"
  [[ -s $out/database.dump ]] || fail "Empty archive"
  (cd "$out" && sha256sum database.dump counts > SHA256SUMS)
  checksum_ok "$out" || fail "Archive checksum failed"

  scratch_id=$(new_database)
  ready "$scratch_id"
  sql "$scratch_id" <<'SQL'
CREATE ROLE leetkob_worker NOLOGIN;
CREATE ROLE leetkob_mail NOLOGIN;
SQL
  # Keep ownership and ACLs. Never run pg_restore against the source.
  engine exec -i "$scratch_id" pg_restore --exit-on-error --single-transaction \
    -U "$owner" -d "$database" < "$out/database.dump" 2>"$out/restore-errors"
  inventory "$scratch_id" > "$out/restored"
  [[ $(busy_count "$source") == 0 ]] || fail "Source became busy"
  inventory "$source" > "$out/after"
  cmp -s "$out/counts" "$out/after" || fail "Source counts changed"
  cmp -s "$out/counts" "$out/restored" || fail "Restore mismatch"
  checksum_ok "$out" || fail "Archive changed"
  echo "PASS isolated restore, migration versions, worker grants and public table counts"
}

build_api() {
  local dir="$work/$1"
  mkdir "$dir"
  git archive "$2" apps/backend deploy/Dockerfile.backend deploy/Dockerfile.backend.dockerignore | tar -xf - -C "$dir"
  engine build -q -f "$dir/deploy/Dockerfile.backend" --label "org.opencontainers.image.revision=$2" \
    -t "$3" "$dir" > /dev/null
}
start_api() {
  local i
  api_id=$(DATABASE_URL="postgres://$owner:$temporary@127.0.0.1:5432/$database?sslmode=disable" \
    engine run -d --network "container:$drill_id" --read-only --tmpfs /tmp --cap-drop ALL \
      --security-opt no-new-privileges -e DATABASE_URL -e WEB_ORIGIN=http://127.0.0.1:3000 "$1")
  for ((i=0;i<40;i++)); do
    if engine exec "$api_id" curl -fsS --max-time 3 http://127.0.0.1:8080/healthz 2>/dev/null | grep -q '"status":"ok"'; then return; fi
    sleep 1
  done
  fail "API health check failed"
}
stop_api() {
  engine stop -t 20 "$api_id" >/dev/null
  engine rm -v "$api_id" >/dev/null
  api_id=
}
# Exercise both queue fences with synthetic records only in the disposable DB.
exercise_queue() {
  sql "$drill_id" <<'SQL'
INSERT INTO users(email,display_name,role,password_hash)
VALUES ('fixture@example.invalid','Recovery fixture','student','disabled');
INSERT INTO classes(name) VALUES ('before-cutover');
INSERT INTO labs(class_id,created_by,title,statement,opens_at,deadline,cpu_seconds,memory_mib)
SELECT classes.id,users.id,'fixture','sample',now(),now()+interval '1 day',1,64 FROM classes,users;
INSERT INTO submissions(id,lab_id,author_user_id,source,source_sha256,state,received_at,generation,test_revision,constraint_revision)
SELECT gen_random_uuid(),labs.id,users.id,'',repeat('0',64),'queued',now(),1,1,1 FROM labs,users;
INSERT INTO jobs(id,submission_id,lab_id,kind,attempt,generation,test_revision,constraint_revision,source_sha256,state,created_at)
SELECT gen_random_uuid(),id,lab_id,'judge',0,1,1,1,source_sha256,'pending',now() FROM submissions;
SQL
  [[ $(busy_count "$drill_id") == 1 ]] || fail "Pending job went unnoticed"
  sql "$drill_id" <<<"UPDATE jobs SET state='leased',attempt=1"
  [[ $(busy_count "$drill_id") == 1 ]] || fail "Leased job went unnoticed"
  sql "$drill_id" <<<"UPDATE jobs SET state='done',completed_at=now()"
  echo "PASS refused pending and leased jobs"
}

drill() {
  plan
  work=$(mktemp -d)
  local key
  key=$(openssl rand -hex 10)
  old_image="leetkob-drill-$key:previous"
  new_image="leetkob-drill-$key:candidate"
  build_api previous "$pa5" "$old_image"
  build_api candidate "$candidate" "$new_image"
  owner=leetkob
  database=leetkob
  drill_id=$(new_database)
  ready "$drill_id"
  start_api "$old_image"
  stop_api
  git show "$pa5:apps/backend/db/002_worker_permissions.sql" | sql "$drill_id"
  exercise_queue
  snapshot "$drill_id" "$work/backup"
  [[ $(sql "$scratch_id" <<<"SELECT count(*) FROM classes WHERE name='before-cutover'") == 1 ]] || fail "Missing original record"
  [[ $(sql "$scratch_id" <<<"SELECT count(*) FROM submissions s JOIN jobs j ON j.submission_id=s.id WHERE j.state='done'") == 1 ]] || fail "Missing submission or job"
  printf 'corrupt' >> "$work/backup/database.dump"
  if checksum_ok "$work/backup"; then fail "Damaged backup accepted"; fi
  echo "PASS rejected a modified disposable archive"
  start_api "$new_image"
  [[ $(busy_count "$drill_id") =~ ^[1-9][0-9]*$ ]] || fail "Live clients went unnoticed"
  sql "$drill_id" <<<"INSERT INTO classes(name) VALUES ('after-cutover')"
  stop_api
  start_api "$old_image"
  [[ $(sql "$drill_id" <<<"SELECT count(DISTINCT name) FROM classes WHERE name IN ('before-cutover','after-cutover')") == 2 ]] || fail "Rollback lost writes"
  [[ $(sql "$scratch_id" <<<"SELECT count(*) FROM classes") == 1 ]] || fail "Restore is not isolated"
  echo "PASS PA5 -> candidate -> PA5 API health and both writes on the original database"
}

backup_pa5() {
  [[ $(date -u +%Y%m%d%H%M%S) -gt 20261230150000 ]] || fail "PA5 marking window still protected"
  [[ $EUID == 0 && $(hostname -s) == vm-leetkob-pa3 ]] || fail "Only the authorized release host as root"
  plan
  [[ $candidate != "$pa5" && $(pwd -P) == "/opt/leetkob-releases/$candidate" ]] || fail "Unexpected release path"
  local changes
  changes=$(git status --porcelain)
  [[ -z $changes ]] || fail "Dirty release checkout"
  git merge-base --is-ancestor "$candidate" refs/remotes/origin/main || fail "Expected a release on origin/main"
  local service rows source base=/etc/leetkob/backups out
  [[ -d $base && ! -L $base && $(stat -c '%u:%a' "$base") == 0:700 ]] || fail "Need a private root-owned backup directory"
  for service in api web worker; do
    rows=$(engine ps -a --filter label=com.docker.compose.project=leetkob \
      --filter label=com.docker.compose.service="$service" \
      --format '{{.State}}|{{.Label "org.opencontainers.image.revision"}}')
    [[ $rows == "exited|$pa5" ]] || fail "Expected one stopped PA5 $service"
  done
  source=$(engine ps --no-trunc --filter label=com.docker.compose.project=leetkob \
    --filter label=com.docker.compose.service=postgres --filter health=healthy --format '{{.ID}}')
  [[ $source =~ ^[0-9a-f]{64}$ ]] || fail "Expected one healthy project database"
  local expected actual
  expected=$(engine image inspect -f '{{.Id}}' "$pg_image")
  actual=$(engine inspect -f '{{.Image}}' "$source")
  [[ $expected =~ ^sha256:[a-f0-9]{64}$ && $actual == "$expected" ]] || fail "PostgreSQL image mismatch"
  owner=$(engine exec "$source" printenv POSTGRES_USER)
  database=$(engine exec "$source" printenv POSTGRES_DB)
  [[ $owner =~ ^[a-z_][a-z0-9_]*$ && $database =~ ^[a-z_][a-z0-9_]*$ ]] || fail "Unexpected database identity"
  out="$base/pa5-$(date -u +%Y%m%dT%H%M%SZ)"
  snapshot "$source" "$out"
  printf '%s\n' "$pa5" > "$out/VERIFIED"
  echo "Verified private snapshot: $out"
}

[[ $# == 1 ]] || fail "Usage: $0 plan | drill | backup-pa5"
case $1 in
  plan) plan ;;
  drill|backup-pa5)
    temporary=$(openssl rand -hex 24)
    if [[ $1 == drill ]]; then drill; else backup_pa5; fi ;;
  *) fail "Unknown operation" ;;
esac
