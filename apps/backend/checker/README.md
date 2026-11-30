# PA#3 checker image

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
The model-off 102-pair check decides all 55 ban-list pairs and leaves all 47
semantic pairs `unsure`, with zero wrongful deductions and zero provider calls.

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

## Real-model mode

The bundled offline image has a native parser and must never receive a provider
key. Live evaluation instead runs the trusted Go checker with access to Docker
and the separately qualified `leetkob-local-analyzer:pa3` image.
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
| `CHECKER_ISOLATED_ANALYZER`                                           | Must be `1` before live checker dispatch; analysis remains behind the qualified isolation controller.                                                                                             |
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
