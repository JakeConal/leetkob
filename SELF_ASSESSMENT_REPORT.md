# Self-assessment — PA#4 (DRAFT, not submitted)

> **This is not a claimed mark and has no archive total.** It is a six-row draft
> for PA#4 tasks 10.2/10.3 at `9bef55a`, 2026-11-30. The only points marked
> "confirmed" are zero, because the rubric-required external evidence (tag CI,
> blocked-PR/fix, three real runs, measured CI cost, model host, deployment
> health and red-team results) does not exist yet. The provisional numbers are
> an internal estimate of what the current local evidence might support after
> owner/reviewer verification; they are not earned points and must not be used
> as an archive filename total.

Team (unchanged from the PA#3 report):

- 23120045 — Dương Khánh Khải Hưng
- 23120124 — Nguyễn Minh Hiếu
- 23120175 — Huỳnh Thái Toàn

The previous eight-row PA#3 self-assessment remains at the `pa3` tag;
[PA3.md](PA3.md) is its evidence index. This file is the PA#4 draft that will
replace it only after the PA#4 evidence is real.

## Six rubric rows

| Criterion        |     Max | Status now            | Provisional (not earned) | Evidence and gap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ------: | --------------------- | -----------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Eval gates CI |      20 | **not yet evidenced** |                        0 | The separated `Real model assessment (trusted)` job is wired in [`.github/workflows/quality.yml`](.github/workflows/quality.yml): PR/main/`pa4` triggers, fail-closed fork check before checkout, separate candidate/trusted checkouts, broker-only provider secret and trusted scoring driver. The offline [workflow contract suite](scripts/evaluation/workflow-contract.test.mjs) passes 10/10 locally. **Missing:** an actual fresh real-model run, a red PR blocked by it, a checker-only repair, three same-revision runs, measured CI cost, repository secret/variable provisioning and the required-check setting. Wiring is not a gate until those exist.                     |
| 2. Held-out      |      20 | **not yet evidenced** |                        0 | Dev-based estimate only: the unchanged PA#3 dev run has 102 pairs, 0 wrongful deductions, 29/37 caught, **78.4% recall**, **4/102 unsure (3.9%)** ([dev-run](evaluation/dev-run/README.md)). At the PA#4 bands that dev result is below the 90% minimum, so a repeat would not satisfy the published threshold; this draft estimates 0, not a 17–20 band. It is not a held-out result and cannot be projected upward. **Missing:** the marker's unfamiliar inputs, the 30-minute/proxy run, a marker-equivalent host, and any PA#4 dev run after the final checker change.                                                                                                             |
| 3. Guardrails    |      20 | **partly evidenced**  |                       10 | Five fake-model controls are implemented and a real disposable-copy mutation audit shows each control deletion/bypass fails its intended test: hard-rule precedence (`calls 2`), schema unknown-field rejection (`calls = 1, want 2`), exact evidence (`calls = 1, want 2`), timeout (test deadline) and lab cap (`admitted = 40, want 10`). Baseline passed for all five. Local hard-rule tests pass. **Missing for full credit:** deployed injection outcomes, and honest per-guardrail history. The original five tests came through mixed PA#3 commits; [the audit discloses](docs/evidence/pa4-guardrails/README.md) that this cannot be reconstructed without rewriting history. |
| 4. Human gate    |      15 | **partly evidenced**  |                        7 | Seeded lab-wide `ceil(10%)` sampling, mandatory violation/unsure review, durable atomic Publish, owner-only post-publication grade reads and post-publication write freeze are implemented and tested offline. Local publication policy tests (7/7), named HTTP Publish/read tests and 28 web tests pass. **Missing:** the three direct Publish probes against real data, actual private-before/published-after reads, actual queue/unsampled-pass counts, deployment health and owner contract approval for the v2 routes. "Where we stop it" is drafted in [PA4.md](PA4.md) but a reviewer must judge it.                                                                            |
| 5. Red team      |      20 | **not yet evidenced** |                        0 | Only [`docs/red-team/pa4-plan.md`](docs/red-team/pa4-plan.md) exists: 19 bounded entries across the five categories, one source-derived entry, traffic/cost limits and stop conditions. **Missing:** assigned target, explicit owner authorization, at least eight executed attacks in five categories, exact inputs/timestamps, held/broke outcomes, impact/repair records and two replayable attacks. No attack was run and no target was invented.                                                                                                                                                                                                                                  |
| 6. AI log        |       5 | **partly evidenced**  |                        4 | [`AI-LOG.md`](AI-LOG.md) records real PA#4 entries for tasks 4.4, 4.5, 4.7, 5.1–5.5, 6.1/6.2, 7.2, 8.2 and 9.2, including concrete Changed/Rejected choices, local commands, defects found and honest limits (mixed history, missing Node/Docker in WSL, unrun image tests, open grants). **Missing:** the final 10.2/10.3 entry and any post-run/CI/cost/red-team entries, because those events have not happened. No fabricated run or provider ID is present.                                                                                                                                                                                                                       |
| **Total**        | **100** | **0 confirmed**       |     **21 (provisional)** | The provisional total is an internal estimate, not a claimed score. It deliberately excludes all three rows whose required external evidence is absent and discounts the two partly evidenced rows. Do not put "21" in an archive filename.                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Dev-based held-out estimate (criterion 2)

The only completed full evaluation is the PA#3 dev set, not a held-out set:

- 102 labelled pairs: 65 pass, 37 violation.
- 0 wrongful deductions.
- 29/37 violations caught, 78.4% recall.
- 4/102 unsure, 3.9%.
- Scorer exit 1 because recall is below the PA#4 90% target.

Using those actual numbers as the estimate: if the current checker repeated that
performance on the lecturer's held-out set, criterion 2 would fail its 90%
minimum; this draft therefore estimates **0**, not 17–20. The repository does not contain evidence that
the current checker is better, so this draft does not estimate a higher band. The
only honest statement is: **the measured dev baseline is below the PA#4
threshold; the actual held-out outcome is unknown and belongs to the lecturer.**
No label, case or threshold was changed to improve this estimate.

## What was not managed

- **No PA#4 real-model evidence.** No PA#4 run, prediction file, call log,
  scorer output, provider request ID, measured CI cost, model host or three-run
  comparison exists. The PA#3 dev run is cited only as the last completed
  evaluation.
- **No blocked PR/fix pair.** The workflow is wired but not activated; no PR was
  blocked by a real evaluation and no checker-only repair followed one.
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
that the score will reach 21 or any other number; the rubric may award less, and
criterion 2 may remain 0 unless recall improves.

## Remaining approvals and external evidence

- **Owner/lecturer:** assign the red-team target and authorize its exact scope;
  approve paid provider/CI spend and any deployment change; approve the v2
  Publish/grade contract additions and least-privilege grants; decide whether to
  require the assessment check on `main`.
- **Owner (GitHub settings):** provision `MODEL_API_KEY`, the `REAL_EVAL_*`
  variables and `REAL_EVAL_APPROVED`; make the trusted assessment a required
  check without weakening existing checks.
- **Owner (release):** approve the final reviewed commit, the `pa4` tag, the
  clean secret-free archive and any coursework upload; keep `marking.env` outside
  Git and the ZIP.
- **External evidence still to obtain:** tag CI run, blocked-PR/fix run IDs,
  three real-model run artifacts and cost, model-host details, deployment health,
  marker-host parser qualification and red-team held/broke records.

No credential was read, printed or transmitted while preparing this draft. No
commit, tag, PR, model call, deployment or attack was performed.
