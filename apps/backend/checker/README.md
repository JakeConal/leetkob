# LeeTKOB checker image

Stage prediction inputs separately from labels, tests and the scorer, then run
this dataset-independent command from the repository root:

```bash
docker build -f apps/backend/checker/Dockerfile -t leetkob-checker:pa3 apps/backend
checker_inputs=$(mktemp -u /tmp/leetkob-checker-inputs.XXXXXX)
node scripts/evaluation/sources.mjs stage evaluation/official "$checker_inputs"
checker_out=$(mktemp -d /tmp/leetkob-checker.XXXXXX)
chmod 0777 "$checker_out"  # prediction artifacts only; uid 65534 writes here

docker run --rm --network none --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 64 --memory 512m --memory-swap 512m \
  --user 65534:65534 \
  -v "$checker_inputs:/data:ro" -v "$checker_out:/out" \
  -e MODEL_OFF=1 \
  leetkob-checker:pa3 --data /data --predictions /out/predictions.jsonl
```

The same staging command accepts `evaluation/team-cases` or a new dataset in the
supported layout. Discovery never switches on a known problem ID. The image
runs libclang inside its credential-free container, decides ban-list constraints
and emits `unsure` for other constraints. `MODEL_OFF=1` is selected before any
provider configuration or credential access. Output is atomic JSONL, one row
per solution/constraint pair. No score is claimed by prediction generation.

Run scoring separately in the trusted context:

```bash
node evaluation/official/eval.mjs --data evaluation/official \
  --predictions "$checker_out/predictions.jsonl" --json "$checker_out/summary.json"
node scripts/evaluation/sources.mjs verify evaluation/official
```

Scorer exit 0 passes thresholds; exit 1 is a valid run below a threshold; exit 2
means invalid input. Keep the official scorer and all 128 input files unchanged.
On the PA#6 baseline `b1e3f37`, the offline dev run produced 102 predictions
(22 pass, 9 violation, 71 unsure). This fails recall and unsure thresholds.
Use the approved trusted broker for full dev scoring.

## PA#6 team and dev evaluation

From the repository root, after the Docker build above, run the offline team
check with a fresh output path. The command exits nonzero on any error.

```bash
evidence=$(mktemp -d)
RUNNER_TEMP="$evidence" node scripts/evaluation/team-eval.mjs leetkob-checker:pa3 "$evidence/team"
RUNNER_TEMP="$evidence" node scripts/evaluation/dev-replay.mjs leetkob-checker:pa3
cat "$evidence/team/summary.json" "$evidence/dev-replay/summary.json"
```

The output must be a fresh `team`, `team-eval` or `real-eval/team` directory beneath the trusted `RUNNER_TEMP` root (the working directory if unset). Use the absolute path. The driver locates Docker in standard Linux or macOS installation directories independently of the shell search path.

The driver copies only prediction inputs, renames solutions in sorted filename
order within each problem (`s01`, `s02`, …), and maps the original verdicts to
the scorer format in temporary storage. Evidence lines for C1 come from the
team sources. They are line 10 in sum-array/sorted, line 9 in sort-chars/using-sort,
line 12 in median/macro (the expansion) and line 9 in upper-line/alloc.
Only the second, label-free staging directory is mounted read-only. The
network-disabled checker writes to a separate directory. The trusted process
runs the pinned scorer and retains predictions and the summary.

The required **Test** job runs both commands even during a paid pause. The dev
command needs a fresh `dev-replay` directory name and pulls the pinned Node image
on first use. The checker and [fixture](../../../evaluation/README.md#offline-dev-regression)
share only a loopback network. The dev result measures regression against recorded
Gemini decisions. A plain `MODEL_OFF=1` dev run still returns semantic unsure.

The separate
**Real model assessment (trusted)** runs the same candidate image first on
trusted team inputs with `MODEL_OFF=1`, then on all official inputs using the
broker. Each score must independently pass the original thresholds with zero
missing predictions. The artifact has `team/{predictions.jsonl,summary.json}`
and the corresponding dev files at its root. A skipped job supplies no combined
result. On PRs the trusted scripts and datasets come from the base commit.
The base must contain the team driver before enabling the paid job on PRs.

## Parser isolation

The image executes `/usr/local/bin/parser-launcher` instead of the libclang
analyzer directly. The launcher applies, before `execve`:

- a Landlock filesystem allowlist (bundled analyzer, compiler/runtime, headers,
  `/work`, and a non-executable `/tmp` scratch area); `/proc`, `/sys`, `/dev`
  except null/urandom, `/data`, `/out` and credential paths are denied;
- a seccomp default-deny syscall allowlist, including denial of network,
  tracing, process-memory, mount and namespace operations;
- closure of inherited descriptors above stderr, `no_new_privs`, a rebuilt
  environment, parent-death signal, and CPU/address-space/stack/FD/process/
  output rlimits.

Kernel support is mandatory. `CHECKER_REQUIRE_PARSER_ISOLATION=1` is set in
the image, the launcher must report success from `--check`, and a missing or
unsupported control exits the checker instead of falling back to raw parsing.
The same launcher is used by `/analyze-isolated` in the Docker-backed live
mode. No additional capability, socket or privilege is required.

`/usr/local/bin/parser-launcher --check` reports the Landlock ABI and installs
a test seccomp filter. The canary image test in
`apps/backend/internal/checker/canary_test.go` covers include, traversal,
symlink, `/proc/self/fd`, resource and negative-control cases. Development
evidence is under `docs/evidence/pa4-parser-isolation/`; it was produced on a
WSL kernel and is not a claim of marker-equivalent qualification.

## Marking with an HTTPS proxy

Use the same image and `--data` / `--predictions` arguments for PA#4 marking.
The image verifies its bundled Landlock/seccomp parser before model setup.
The launcher starts with an empty environment and keeps input, output and
credential paths outside the parser's filesystem allowlist. The checker runs
as UID 65534 with the same read-only profile and requires no Docker socket.

Use `MODEL_OFF=0`, a fixed HTTPS `MODEL_URL` on the declared model host,
`MODEL_NAME`, the owner-provided credential and the explicit prices below.
Set `HTTPS_PROXY` to the marker-provided proxy. The client honors normal
`HTTPS_PROXY` and `NO_PROXY` rules. If they select no proxy for the model URL,
the client refuses the connection and the affected model verdicts stay
`unsure`. The marker's proxy enforces the host allowlist. The checker uses the
configured endpoint as-is, disables redirects and needs no discovery or
download host at runtime.

`RUN_TIMEOUT_SECONDS` defaults to 600. Direct and model-off runs cap it at
1740 seconds, leaving one minute before the marker's 30-minute kill bound.
Trusted broker runs use the workflow's configured deadline. Once the internal
deadline expires, the remaining pairs are written as `unsure` without
starting more parser or model work. The output is still atomic JSONL.

Run the local qualification from `apps/backend`:

```bash
LEETKOB_MARKING_IMAGE_TEST=1 go test ./internal/checker \
  -run '^TestMarkingImageProxyAndOffline$' -count=1 -v -timeout 13m
```

The test builds this Dockerfile, runs an unfamiliar synthetic fixture with
no network and with a TLS model stub behind a one-host CONNECT proxy on an
internal Docker network, and checks that a `NO_PROXY` exclusion refuses
direct access. It validates every JSONL verdict and the hard-rule evidence.
The test uses Docker volume subpaths for private fixture files and per-run
outputs, so the Docker Engine must support `volume-subpath`.
On Windows, set `LEETKOB_MARKING_DOCKER` to the absolute Docker CLI path if
`docker` is outside PATH.

## Other live modes

The separate host CLI can run the trusted Go checker with access to Docker and
the qualified `leetkob-local-analyzer:pa3` image.
`CHECKER_ISOLATED_ANALYZER=1` is mandatory before provider setup; parsing executes
in a credential-free container through the isolation controller.

Live configuration requires `MODEL_OFF=0`, HTTPS `MODEL_URL`, `MODEL_NAME`, a
private `MODEL_TOKEN`, explicit nonnegative
`MODEL_INPUT_MICRO_USD_PER_TOKEN`/`MODEL_OUTPUT_MICRO_USD_PER_TOKEN`, and optionally
`MODEL_CALL_LOG`. Do not type a key into chat, a command argument or a committed
script. Every dispatch reserves against the USD 0.25 lab cap. A schema-repair
attempt reserves again; transport errors have no hidden retry. Unknown usage
has no fabricated cost. Logs contain request ID, tokens, elapsed time and prompt
hash, with no key or prompt body.

The candidate image can instead run in broker mode: set `MODEL_OFF=0`,
`MODEL_BROKER_URL`, `MODEL_BROKER_CAPABILITY`, `MODEL_NAME`, the same explicit
price/token bounds and optionally `MODEL_CALL_LOG`. Broker mode reads no
`MODEL_TOKEN`, `MODEL_URL` or provider key; it sends only the closed sanitized
request to the trusted broker and receives bounded content/usage. Plain HTTP is
accepted only with `MODEL_BROKER_ALLOW_PLAINTEXT=1` for the broker Docker service
on an internal network. The candidate image keeps the parser launcher mandatory,
so parsing remains behind the local isolation boundary. The trusted broker and
the separate scorer stay outside the candidate container; CI wiring and the
required future approvals are documented in [`evaluation/README.md`](../../../evaluation/README.md#ci-real-model-assessment-pa4-task-82).

The non-secret settings and units are:

| Variable                                                              | Meaning                                                                                                                                                                                           |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MODEL_OFF`                                                           | `1` selects offline mode before provider configuration; `0` enables the configured live path.                                                                                                     |
| `CHECKER_ISOLATED_ANALYZER`                                           | Must be `1` for the separate host CLI; the marking image uses its verified bundled launcher.                                                                                                      |
| `MODEL_URL`, `MODEL_NAME`                                             | HTTPS provider endpoint and configured model identifier; the endpoint must not embed credentials or query parameters.                                                                             |
| `MODEL_TIMEOUT_SECONDS`                                               | Per-call deadline; defaults to 90 seconds in the checker.                                                                                                                                         |
| `MODEL_MAX_INPUT_TOKENS`, `MODEL_MAX_OUTPUT_TOKENS`                   | Conservative input/output bounds; checker defaults are 16,000 and 1,500 tokens.                                                                                                                   |
| `MODEL_INPUT_MICRO_USD_PER_TOKEN`, `MODEL_OUTPUT_MICRO_USD_PER_TOKEN` | Explicit nonnegative integer micro-USD per token. A value of `0` is valid only for a verified free tier; a missing/invalid price refuses configuration or dispatch. One cent is 10,000 micro-USD. |
| `MODEL_CALL_LOG`                                                      | Optional path for private checker call provenance; it contains no key or prompt body.                                                                                                             |
| `MODEL_MAX_CALLS_PER_LAB`, `MODEL_MAX_CALLS_PER_DAY`                  | Production worker request ceilings, defaulting to 160 and 1,000 calls.                                                                                                                            |
| `MODEL_AUDIT_DIR`                                                     | Optional private production-worker audit directory.                                                                                                                                               |

The production worker additionally requires `WORKER_ISOLATED_ANALYZER=1` and
reads its credential from the operator-mounted `MODEL_TOKEN_FILE`; the checker
CLI uses the private `MODEL_TOKEN` credential setting. Credential values and
credential files are not non-secret configuration and must never be committed.
The production worker's default input bound is 120,000 tokens; both paths
default to 1,500 output tokens. Prices, reservations, settlements, and the
USD 0.25 cap remain integer micro-USD throughout—there is no cent conversion.

The production worker uses a private token **file**, persistent PostgreSQL
reservations and additional per-lab/daily request ceilings. Its operator setup
is documented in [`deploy/NIM.md`](../../../deploy/NIM.md). The historical first
real evaluation is preserved in [`evaluation/dev-run/`](../../../evaluation/dev-run/README.md),
including its original 78.4% recall and the safety warning about the old command.
No unit or contract test makes a real model request.
