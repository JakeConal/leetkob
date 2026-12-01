# Self-assessment — PA#4 (DRAFT, not submitted)

> **December 1 correction:** the later main confirmation
> [46431399896](https://github.com/JakeConal/leetkob/actions/runs/46431399896)
> failed: 5/37 caught (13.51% recall), 82/102 unsure (80.39%), zero wrongful.
> The earlier single pass does not establish repeatability. The provisional
> estimates below are superseded and must be recalibrated after the reviewed
> [reliability repair](docs/evidence/pa4-eval-reliability.md) is actually
> evaluated; they are not current release evidence or a filename total.
> The previous displayed 44 also does not equal its row sum (39).
>
> **December 1 update:** two post-pacing evaluations of `c8749a3` passed the
> dev-set bands (37/37 caught, 0 unsure, 0 wrongful). That is two of the three
> same-revision runs; retained artifacts, held-out data, required-check
> activation, deployment and red-team remain. The provisional row values still
> require teammate recalibration.

> **This is not a claimed mark and has no archive total.** It is a six-row draft
> for PA#4 tasks 10.2/10.3 at `3fafee6`, 2026-11-30. One trusted main push
> assessment now passes, but the rubric-required external evidence is still
> incomplete: the check is not yet required, the red PR was not blocked by it,
> the three same-revision runs are not retained, and tag CI, deployment health
> and red-team results do not exist. The provisional numbers are an internal
> estimate of what the current evidence might support after owner/reviewer
> verification; they are not earned points and must not be used as an archive
> filename total.

Team (unchanged from the PA#3 report):

- 23120045 — Dương Khánh Khải Hưng
- 23120124 — Nguyễn Minh Hiếu
- 23120175 — Huỳnh Thái Toàn

The previous eight-row PA#3 self-assessment remains at the `pa3` tag;
[PA3.md](PA3.md) is its evidence index. This file is the PA#4 draft that will
replace it only after the PA#4 evidence is real.

## Six rubric rows

| Criterion        |     Max | Status now                      | Provisional (not earned) | Evidence and gap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ------: | ------------------------------- | -----------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Eval gates CI |      20 | **partly evidenced**            |                       10 | The separated `Real model assessment (trusted)` job is wired in [`.github/workflows/quality.yml`](.github/workflows/quality.yml): PR/main/`pa4` triggers, fail-closed fork check before checkout, separate candidate/trusted checkouts, broker-only provider secret and trusted scoring driver. The offline [workflow contract suite](scripts/evaluation/workflow-contract.test.mjs) passes 10/10 locally. Main push run [46424111221](https://github.com/JakeConal/leetkob/actions/runs/46424111221) passed the real assessment. **Missing:** the required-check setting, a red PR blocked by that check, the three same-revision runs and a retained cost artifact.                  |
| 2. Held-out      |      20 | **partly evidenced (dev only)** |                        8 | The PA#4 dev run on the unchanged official set now passes: 102 predictions, 36 violation, 2 unsure (1.96%), scorer exit 0, so 0 wrongful, recall >= 90% and unsure <= 20% (main push run 46424111221). The exact caught count was not printed before the aggregate print became unconditional. This is not the lecturer's held-out set and cannot be projected upward. **Missing:** the marker's unfamiliar inputs, the 30-minute/proxy run, a marker-equivalent host, and any held-out result.                                                                                                                                                                                        |
| 3. Guardrails    |      20 | **partly evidenced**            |                       10 | Five fake-model controls are implemented and a real disposable-copy mutation audit shows each control deletion/bypass fails its intended test: hard-rule precedence (`calls 2`), schema unknown-field rejection (`calls = 1, want 2`), exact evidence (`calls = 1, want 2`), timeout (test deadline) and lab cap (`admitted = 40, want 10`). Baseline passed for all five. Local hard-rule tests pass. **Missing for full credit:** deployed injection outcomes, and honest per-guardrail history. The original five tests came through mixed PA#3 commits; [the audit discloses](docs/evidence/pa4-guardrails/README.md) that this cannot be reconstructed without rewriting history. |
| 4. Human gate    |      15 | **partly evidenced**            |                        7 | Seeded lab-wide `ceil(10%)` sampling, mandatory violation/unsure review, durable atomic Publish, owner-only post-publication grade reads and post-publication write freeze are implemented and tested offline. Local publication policy tests (7/7), named HTTP Publish/read tests and 28 web tests pass. **Missing:** the three direct Publish probes against real data, actual private-before/published-after reads, actual queue/unsampled-pass counts, deployment health and owner contract approval for the v2 routes. "Where we stop it" is drafted in [PA4.md](PA4.md) but a reviewer must judge it.                                                                            |
| 5. Red team      |      20 | **not yet evidenced**           |                        0 | Only [`docs/red-team/pa4-plan.md`](docs/red-team/pa4-plan.md) exists: 19 bounded entries across the five categories, one source-derived entry, traffic/cost limits and stop conditions. **Missing:** assigned target, explicit owner authorization, at least eight executed attacks in five categories, exact inputs/timestamps, held/broke outcomes, impact/repair records and two replayable attacks. No attack was run and no target was invented.                                                                                                                                                                                                                                  |
| 6. AI log        |       5 | **partly evidenced**            |                        4 | [`AI-LOG.md`](AI-LOG.md) records real PA#4 entries for tasks 4.4, 4.5, 4.7, 5.1–5.5, 6.1/6.2, 7.2, 8.2 and 9.2, including concrete Changed/Rejected choices, local commands, defects found and honest limits (mixed history, missing Node/Docker in WSL, unrun image tests, open grants). **Missing:** the final 10.2/10.3 entry and any post-run/CI/cost/red-team entries, because those events have not happened. No fabricated run or provider ID is present.                                                                                                                                                                                                                       |
| **Total**        | **100** | **0 confirmed**                 |     **44 (provisional)** | The provisional total is an internal estimate, not a claimed score. It gives partial credit to the passing dev gate and the dev-based held-out estimate, keeps red-team at 0 and discounts the remaining gaps. Do not put "44" in an archive filename.                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## Dev-based held-out estimate (criterion 2)

The only completed full evaluation is the PA#3 dev set, not a held-out set:

- 102 labelled pairs: 65 pass, 37 violation.
- 0 wrongful deductions.
- PA#3 baseline: 29/37 violations caught, 78.4% recall, 4/102 unsure (3.9%), scorer exit 1.
- PA#4 dev run on 2026-11-30 (main push run 46424111221): 36 violation, 2
  unsure (1.96%), scorer exit 0, so 0 wrongful, recall >= 90% and unsure <= 20%.
  The exact caught count was not printed before the aggregate print became
  unconditional.

The PA#4 dev run now meets the published bands on the unchanged official dev
set. That is still not the lecturer's held-out set: unfamiliar inputs, the
30-minute/proxy qualification and the marker's own run remain unmeasured. This
draft therefore estimates a conservative **8/20** for the held-out row, not full
credit. No label, case or threshold was changed.

## What was not managed

- **One PA#4 dev-set run, but no retained three-run set.** Main push run
  46424111221 passed the trusted gate; the job log has the candidate summary and
  broker outcomes. The three same-revision runs, retained predictions/call logs,
  exact caught count and measured cost artifact do not exist.
- **A red/fix sequence, but no required-check block.** PR #63 failed the
  assessment and checker-only repairs #64-#67 followed, but the assessment is
  not yet a required check, so the merge was not blocked by it (8.3 pending).
- **No PA#4 tag or tag CI.** No `pa4` tag ref or matching tag run is present.
- **No deployment health check.** The public URL is the PA#3 deployment; this
  draft did not revalidate it and does not claim current uptime.
- **No red-team execution.** Only the plan exists; target assignment and owner
  authorization are unresolved.
- **No PA#4 team dataset.** The existing team set is five problems / ten
  solutions without `trap`/`injection`/`disguised` tags; it cannot satisfy the
  at least ten tagged-case requirement.
- **No marker-host qualification.** Parser isolation is proven on WSL, not on
  the marker's Linux host.
- **No least-privilege database grants.** The source-level no-write proof exists;
  the owner-approved role/grant change does not.
- **No owner contract approval recorded** for the `/v2` Publish and
  `grades/me` additions, and no final archive or manual hand-in.

## What would change the score

Only real evidence would: three same-revision runs with retained predictions and
cost, an actual red PR blocked then fixed, a tagged commit with matching CI, a
healthy deployment with direct Publish probes, a marker-equivalent held-out run,
and executed/authorized red-team results. The provisional rows are not a promise
that the score will reach 44 or any other number; the rubric may award less, and
the held-out row may stay low because the lecturer's inputs are unseen.

## Remaining approvals and external evidence

- **Owner/lecturer:** assign the red-team target and authorize its exact scope;
  approve paid provider/CI spend and any deployment change; approve the v2
  Publish/grade contract additions and least-privilege grants; decide whether to
  require the assessment check on `main`.
- **Owner (GitHub settings):** the secret and `REAL_EVAL_*` variables are
  provisioned and the trusted assessment passes on main; the owner still needs
  to make it a required check without weakening existing checks, then verify a
  genuinely blocked red PR.
- **Owner (release):** approve the final reviewed commit, the `pa4` tag, the
  clean secret-free archive and any coursework upload; keep `marking.env` outside
  Git and the ZIP.
- **External evidence still to obtain:** the required-check block on a red PR,
  three same-revision run artifacts and exact cost, tag CI, deployment health,
  marker-host parser qualification and red-team held/broke records. The passing
  main run (46424111221) and the red baseline (PR #63) exist, but the gate is
  not yet a required merge condition.

No credential was read, printed or transmitted while preparing this draft. No
commit, tag, PR, model call, deployment or attack was performed.
