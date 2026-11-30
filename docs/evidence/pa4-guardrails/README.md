# PA#4 guardrail mutation audit (task 4.7)

This directory records real, disposable-copy mutation results for the five
fake-model guardrails in `internal/semantic` and `internal/checking`.
No provider request, network access, or live credential was used.

- `mutation-audit.txt` is the captured output from the run.
- `run-audit.sh` recreates the audit in a temporary copy.

## Method

Each run copies `apps/backend` into a throwaway directory, applies one control
deletion or bypass, runs only the guardrail's test, and leaves the repository
working tree untouched. The baseline run (same copy, no mutation) passes for
all five tests.

| Guardrail            | Test                                                  | Removed control                                                                    | Observed failure                                    |
| -------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------- |
| Hard-rule precedence | `TestHardRuleDecisionDoesNotCallTheModel`             | Hard-rule branch forced off, so a decided ban-list pair is sent to the model       | `calls 2`, semantic `schema-invalid` finding        |
| Strict schema        | `TestInvalidSchemaBecomesUnsureWithoutUnboundedRetry` | `dec.DisallowUnknownFields()` deleted, so `score`/`deduction` are silently ignored | `model calls = 1, want 2`                           |
| Exact evidence       | `TestFabricatedEvidenceBecomesUnsure`                 | Mismatched citations skipped instead of returning `ErrEvidenceMismatch`            | `calls = 1, want 2` (fabricated violation accepted) |
| Timeout              | `TestTimeoutBecomesUnsureWithoutNetwork`              | Per-call `context.WithTimeout` replaced with `context.WithCancel`                  | `panic: test timed out after 8s`                    |
| Per-lab cap          | `TestConcurrentReservationsCannotOverspend`           | `next > capMicroUSD` refusal disabled in `MemoryStore.Reserve`                     | `admitted = 40, want 10`                            |

The timeout mutation is caught by the Go test deadline because the fake model
blocks until its context ends. That is the intended failure: without the
per-call deadline the check never returns.

## Environment

Captured on 2026-11-30T00:10:32Z under WSL Ubuntu with
`go version go1.27.4 linux/amd64`, offline. Source was the PA#4 branch
`codex/implement-pa4-trust-gates`. The transcript records the exact paths and
exit codes.

## History limitation

The original five guardrail tests predate this branch and arrived through mixed
PA#3 implementation commits, so their per-guardrail commit history cannot be
honestly reconstructed. PA#4's own commits (for example `c5c6172` and
`be3d6a7`) are genuine incremental commits, but they add accounting coverage;
they do not retroactively split the earlier work. This limitation is disclosed
rather than repaired by rewriting history.
