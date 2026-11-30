# PA#4 offline verification — 2026-11-30

This is a local verification record, not CI and not a release claim. It was run
in the worktree `C:\Users\Hieu Nguyen\AppData\Local\Temp\opencode\leetkob-pa4-apply`
on branch `codex/implement-pa4-trust-gates` after commit `3793761`.

## Commands and results

| Check             | Command                                                                                                                            | Result                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Go vet            | `go vet ./...` in `apps/backend`                                                                                                   | pass                                                                           |
| Go tests          | `go test -count=1 -timeout 600s -skip '^TestImageMatchesTeamCaseLabels$' ./...` with disposable `postgres:18` on `127.0.0.1:55432` | all packages pass, including PostgreSQL, sandbox, broker, publication and HTTP |
| Web tests         | `npm test --workspace @leetkob/web`                                                                                                | 28 pass, 0 fail, 0 skipped                                                     |
| Web build         | `npm run build --workspace @leetkob/web`                                                                                           | pass; `/live/labs/[labId]/result` in the route manifest                        |
| Web typecheck     | `npm run typecheck --workspace @leetkob/web`                                                                                       | pass                                                                           |
| Workflow contract | `node --test scripts/evaluation/workflow-contract.test.mjs`                                                                        | 10 pass                                                                        |
| Official source   | `node scripts/evaluation/sources.mjs verify evaluation/official`                                                                   | 128 pinned files verified                                                      |
| Secret scan       | `npm run security:secrets`                                                                                                         | pass after the disclosed history rewrite below                                 |

## Environmental exclusions

- `TestImageMatchesTeamCaseLabels` needs Node inside the Go/WSL environment and
  was skipped; the equivalent model-off checker image run on team cases was
  exercised separately with the pinned image and produced 6 pass / 4 violation.
- The Windows Go toolchain is older than `go.mod`; Go checks above were run in
  WSL with Go 1.27.4.
- `go test -race` needs cgo/gcc and was not run.
- No Playwright/browser runner is installed, so 6.1/6.2 browser-only
  focus/narrow-screen checks remain manual.
- No real provider, model call, deployment, tag, CI run or red-team execution
  was performed.

## Secret-scan finding

The working tree and branch history were corrected so no commit contains the
synthetic key-shaped marker. The marker was a deliberately fake test string,
not a live credential. The local branch history was rewritten only from the
red-team plan commit onward to replace that exact string; the pre-rewrite
commits are preserved in an external bundle at
`%TEMP%\\pa4-pre-rewrite.bundle`, and the secret scanner and its rules were
**not** weakened or skipped. `npm run security:secrets` now passes. The rewrite
changed commit hashes from `bd8e3c8` onward; PA4/self-assessment hash references
were updated.
