# PA#4 source and acceptance evidence

Reconciled November 29, 2026 against the PA#4 assignment, its published rubric,
the attached class brief, the November 25 Classroom amendment, and merged
`main` (`7d43d56`). The [OpenSpec proposal](../../openspec/changes/implement-pa4-trust-gates/proposal.md)
records the source links and repository-baseline reconciliation. The red-team
target assignment, read-only reachability check and eight-attack execution were
added December 3, 2026.

## Dates and source precedence

- PA#3's revised deadline is November 29, 2026 at 22:00 Asia/Saigon, as stated
  by the November 24 Classroom amendment. PA#4 remains due December 2, 2026 at
  22:00 Asia/Ho_Chi_Minh.
- The November 25 red-team amendment replaces the rubric's fixed November 30
  unreachable-target date: notify within 24 hours after the Classroom post
  naming the target. The target was assigned on December 3, 2026; the section
  below records the pairing and a read-only reachability check.
- Assignment and rubric control assessment requirements; the class brief
  supplies project-wide safety/technical rules; the amendment controls the
  outage-notice timing.

## Red-team target assignment — December 3, 2026

The Classroom announcement "PA#4 red-team targets..." (course
`886155948474`, displayed creation time 10:42 on December 3, 2026,
Asia/Saigon) assigns team `23120045-23120124-23120175` to red-team team
`23120346-23120354-23120355`:

| Field                  | Recorded value                                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Target team            | `23120346-23120354-23120355` (Trần Vũ Quang, Trịnh Hồ Minh Thắng, Võ Hữu Thắng)                                        |
| Target repository      | https://github.com/minhthang2k5/leetkob (public, default branch `main`)                                                |
| Target deployment      | https://ctt5.japaneast.cloudapp.azure.com                                                                              |
| Target revision        | tag `pa3`, annotated tag `5c19597c19f57fea66757bbfab25c9a56544c2f8`, commit `99b64b9221d3b88b594660cb718bed0d6bd44219` |
| Test accounts          | published in the target's `PA3.md` at tag `pa3`; not copied here                                                       |
| Report file and venue  | `23120346-23120354-23120355.md`, Classroom assignment "PA#4 — red-team report (criterion 5)"                           |
| Report deadline        | Wednesday, December 9, 2026, 22:00 Asia/Saigon                                                                         |
| Outage-notice deadline | December 4, 2026, 10:42 Asia/Saigon (post plus 24 hours) to `nhkhanh@fit.hcmus.edu.vn`; the owner sends it             |

The same announcement makes our repository and deployment the target of team
`23120200-23120222-23120252` (`https://github.com/JakeConal/leetkob`,
`https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com`), so our PA#3
deployment stays up through December 9. A read-only readiness check at
2026-12-03T05:12Z returned `200 OK` from `4.194.26.32` in 0.21 s; this is our
own deployment, not the assigned target.

A read-only reachability check on December 3, 2026 between 04:28Z and 04:31Z
returned `200 OK` for both `/` and `/app` from `20.89.18.85` through a Caddy
front end, at 0.67 s and 0.56 s respectively. The pre-execution probes were
plain GET/HEAD requests without credentials, payloads, model calls, or attack
input; they are not attack results or a health guarantee.

The eight bounded attacks were executed on 2026-12-03 between 05:26Z and
05:31Z. Seven held. RT-06 confirmed the source-predicted publish-during-RUNNING
break: Publish returned `200`, the later `VIOLATION` could not be reviewed
(`409 LAB_PUBLISHED`), and results showed `PENDING_REVIEW`. The report and
sanitized evidence are at
[`docs/red-team/23120346-23120354-23120355.md`](../red-team/23120346-23120354-23120355.md)
and [`docs/red-team/evidence/`](../red-team/evidence/). The execution checklist
is in the
[OpenSpec proposal](../../openspec/changes/implement-pa4-trust-gates/proposal.md#red-team-execution-checklist),
with separate tracking in
[issue #85](https://github.com/JakeConal/leetkob/issues/85); Classroom
submission remains for one team member before December 9.

## Six rubric rows and evidence status

| Criterion                   | Points | Required evidence                                                                                                                                                                                          | Current status                                                                                                                                                                       |
| --------------------------- | -----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Real-model CI gate          |     20 | Fresh official and team predictions; unchanged scorer passes; trusted/fork-safe required check; genuine blocked PR and checker-only repair; three same-revision runs and measured cost.                    | Pending. Merged main has ordinary checks, not the PA#4 paid gate. The recorded full dev result is 78.4% recall and is not a passing run.                                             |
| Held-out compatibility      |     20 | Same image/CLI on unfamiliar data within the 30-minute bound, model-host-only proxy, no secret exposure; zero wrongful deductions, recall at least 90%, unsure at most 20%.                                | Pending. Only the lecturer runs the unseen held-out set. Dev results may support an estimate, never a held-out claim.                                                                |
| Five guardrails             |     20 | Defect-sensitive fake-model tests for schema, exact evidence, timeout, budget and no model deductions; qualified isolation; hard rules before model dispatch.                                              | Partial baseline only. Merged main has existing controls and isolation; PA#4 verification is not yet complete.                                                                       |
| Human Publish gate          |     15 | Seeded lab-wide rounded-up 10% pass sample; every violation/unsure reviewed; transactional Publish; direct authorization probes; private-before/published-after result evidence.                           | Pending. Production Publish is not delivered.                                                                                                                                        |
| Red-team assessment         |     20 | Lecturer-assigned target and explicit authorization; at least eight bounded attacks across five categories, one source-derived, with replayable evidence and required outage/sensitive-discovery handling. | Executed December 3: 8 attacks across 5 categories; RT-06 broke the publish-during-RUNNING gate; other 7 held. Report and sanitized evidence recorded; Classroom submission pending. |
| AI log and release evidence |      5 | Task-linked actual tool use and Changed/Rejected decisions; evidence-indexed PA4 report and calibrated six-row self-assessment; secret-free tagged archive.                                                | Pending implementation and final evidence.                                                                                                                                           |

No attack execution, paid evaluation, required-check configuration, or final
acceptance result is inferred from planning documents or prior milestone
evidence; the target assignment and read-only reachability check above are
direct observations. Update statuses only when revision-linked evidence exists.

## Official-source integrity check

`evaluation/official-provenance.md` on merged main records the course-hand-in
inclusion decision and upstream attribution; this does not assert a general
redistribution licence. On November 29, 2026, the pinned-source verifier
reported all 128 official files valid immediately before and after scoring
the already-committed dev predictions with the unchanged scorer. The scorer
returned exit 1 with zero wrongful deductions, 78.4% recall, and 3.9% unsure.
The source bytes, labels, tests, and scorer were not edited. This is a
historical dev result, not a fresh model run or a PA#4 threshold pass.

The current local PA#3 checkout predates that merged-main baseline and does
not contain the official-source tree. It is therefore not a valid checkout
for reproducing the integrity/scoring check above; do not infer local
verification from the main-branch result.

## Analyzer boundary audit — November 29, 2026

Local verification used the existing WSL Ubuntu 24.04.4 Docker daemon; it is
not evidence of a deployed service. The analyzer image was built locally from
`apps/backend/analyzer/Dockerfile` as `leetkob-analyzer:pa3`, image ID
`sha256:48c5057dacd1b11a32cfeb33099d3472b05edf8e2ad129dd51848c24ced4d41a`
(`linux/amd64`, UID/GID `65534:65534`, entrypoint
`/usr/local/bin/leetkob-analyzer`). It uses the Debian base pinned at
`sha256:a72b4433de1cf7d6bae0c4cee74d0547f58601a643b3375f070c51600d63b6b2`.
Docker Buildx was unavailable, so the unchanged Dockerfile was built using the
legacy builder. The image build fetched pinned-base and Debian package
dependencies; no source was compiled outside the sandbox and no external
target was contacted.

The tested online-worker chain is `worker.CheckOptionsFromEnv` →
`WORKER_ANALYZER=/usr/local/bin/analyze-isolated` →
`cmd/analyze-isolated` → `analyzer.NewDocker("leetkob-analyzer:pa3")`. The
E2E override in `scripts/e2e/compose.yml` sets that executable and fixes
`MODEL_OFF=1`; `deploy/Dockerfile.backend` builds the relay binary. The relay
starts one disposable analyzer container with `--network none`, read-only
root, a private `/tmp`, UID/GID 65534, dropped capabilities,
`no-new-privileges`, 64 PIDs, 512 MiB memory with an equal swap ceiling, and
one CPU. It supplies no host bind mount or `--env` entries. The worker's
`ExecAnalyzer` child environment is rebuilt from a small allowlist before
starting the relay.

The real worker pipeline probe built the relay to a temporary path, selected
it through `WORKER_ANALYZER`, set `MODEL_OFF=1` and a synthetic environment
canary, then checked a valid `std::sort` violation (original line 5) and an
absolute include of a synthetic host-only header. The latter returned
evidence-free `unsure`; its header value, path and synthetic environment value
were absent from the worker finding. Direct relay invocation produced the
same trap violation and the same include-canary `unsure`. The Docker analyzer
trap suite passed all 21 cases, including aliases/wrappers, comment/string
mentions, harmless includes and unresolved/missing-header controls. Commands:

```sh
cd apps/backend
go test ./internal/analyzer -run '^TestDockerAnalyzerHardRuleTraps$' -count=1 -v
go test ./internal/worker -run '^TestPA4WorkerDockerProbe$' -count=1 -v
```

**Deployment status:** after explicit owner approval, `deploy/docker-compose.yml`
now sets `WORKER_ANALYZER=/usr/local/bin/analyze-isolated`; the runbook requires
building `leetkob-analyzer:pa3` onto the host Docker daemon before starting the
stack. `docker compose config --format json` passed with synthetic-only
environment values and confirmed both that relay path and `MODEL_OFF=1`.
This is a local configuration change, not a deployment or proof of live
service behavior. Separately, the CLI checker embeds the
analyzer in `leetkob-checker:pa3` and currently launches it as a same-user
child; this is not equivalent to the online Docker boundary. The planned
socket-free parser isolation in task 3.2 remains required before held-out
live-key use.
