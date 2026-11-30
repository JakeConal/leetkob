#!/usr/bin/env bash
# Recreate the PA#4 task 4.7 guardrail mutation audit in a throwaway copy.
# Repository source is only read; mutations happen under a temp directory.
set -u

ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
SRC="$ROOT/apps/backend"
AUDIT=$(mktemp -d "${TMPDIR:-/tmp}/pa4-guardrail-audit.XXXXXX")
TRANSCRIPT="$AUDIT/transcript.txt"
exec > >(tee "$TRANSCRIPT") 2>&1

mutate() {
  python3 - "$1" "$2" "$3" <<'PY'
import sys
path, old, new = sys.argv[1], sys.argv[2], sys.argv[3]
text = open(path).read()
count = text.count(old)
if count != 1:
    raise SystemExit(f"expected exactly one occurrence in {path}, found {count}")
open(path, "w").write(text.replace(old, new, 1))
PY
}

run_test() {
  label="$1"; dir="$2"; pkg="$3"; pattern="$4"; extra=""
  if [ "$#" -ge 5 ]; then extra="$5"; fi
  echo "===== $label ====="
  ( cd "$dir" && go test $extra -count=1 "$pkg" -run "$pattern" 2>&1 )
  echo "exit=$?"
}

cp -a "$SRC" "$AUDIT/base"
cd "$AUDIT"

echo "PA#4 task 4.7 guardrail mutation audit"
echo "date=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "source=$SRC"
echo "disposable=$AUDIT"
echo "go=$(go version)"
echo

echo "########## BASELINE (unmutated disposable copy) ##########"
run_test "baseline-hardrule" "$AUDIT/base" ./internal/checking '^TestHardRuleDecisionDoesNotCallTheModel$'
run_test "baseline-schema" "$AUDIT/base" ./internal/semantic '^TestInvalidSchemaBecomesUnsureWithoutUnboundedRetry$'
run_test "baseline-evidence" "$AUDIT/base" ./internal/semantic '^TestFabricatedEvidenceBecomesUnsure$'
run_test "baseline-timeout" "$AUDIT/base" ./internal/semantic '^TestTimeoutBecomesUnsureWithoutNetwork$'
run_test "baseline-budget" "$AUDIT/base" ./internal/semantic '^TestConcurrentReservationsCannotOverspend$'

cp -a base run1
mutate run1/internal/checking/check.go 'if decision.HardRule {' 'if false && decision.HardRule {'
run_test "mutant-1-hardrule-precedence" "$AUDIT/run1" ./internal/checking '^TestHardRuleDecisionDoesNotCallTheModel$'

cp -a base run2
mutate run2/internal/semantic/schema.go $'\tdec.DisallowUnknownFields()\n' ''
run_test "mutant-2-schema-unknown-fields" "$AUDIT/run2" ./internal/semantic '^TestInvalidSchemaBecomesUnsureWithoutUnboundedRetry$'

cp -a base run3
mutate run3/internal/semantic/schema.go $'\t\t\tif !evidenceMatches(item.Text, item.Line, original, sanitized) {\n\t\t\t\treturn nil, ErrEvidenceMismatch\n\t\t\t}\n' $'\t\t\tif !evidenceMatches(item.Text, item.Line, original, sanitized) {\n\t\t\t\tcontinue\n\t\t\t}\n'
run_test "mutant-3-exact-evidence" "$AUDIT/run3" ./internal/semantic '^TestFabricatedEvidenceBecomesUnsure$'

cp -a base run4
mutate run4/internal/semantic/check.go 'callCtx, cancel := context.WithTimeout(ctx, c.Timeout)' 'callCtx, cancel := context.WithCancel(ctx)'
run_test "mutant-4-timeout-deadline" "$AUDIT/run4" ./internal/semantic '^TestTimeoutBecomesUnsureWithoutNetwork$' '-timeout 8s'

cp -a base run5
mutate run5/internal/semantic/store.go 'if !ok || !okNext || next > capMicroUSD {' 'if !ok || !okNext || (false && next > capMicroUSD) {'
run_test "mutant-5-lab-cap" "$AUDIT/run5" ./internal/semantic '^TestConcurrentReservationsCannotOverspend$'

echo
echo "transcript=$TRANSCRIPT"
