# quality-gate Specification

## Purpose

Defines the reproducible repository checks, secret-safety controls, protected-branch behavior, and auditable evidence that keep LeeTKOB changes trustworthy.

## Requirements

### Requirement: Reproducible local checks
The repository SHALL document one root command each for lint, format verification, static type checking, and automated tests. Each SHALL cover the API and web workspaces and the Go API, worker, and checker packages, and succeed in a fresh supported environment after documented setup. Go formatting, vet, builds, tests, supported race checks, and pinned vulnerability scanning SHALL have explicit coverage without weakening existing checks.

#### Scenario: Contributor runs the documented harness
- **WHEN** a contributor follows the README setup and runs each documented check command
- **THEN** lint, format verification, type checking, and tests cover both applications and complete successfully without undocumented preparation

#### Scenario: PA3-GATE-01 Go package fails
- **WHEN** an API, worker, or checker package has a compile, test, or static-check failure
- **THEN** the applicable root command fails rather than silently checking only the Node workspaces

### Requirement: CI command parity
Pull-request CI SHALL install from the lockfile and execute the same four commands documented for local use.

#### Scenario: Pull request runs quality checks
- **WHEN** a pull request targets `main`
- **THEN** CI runs separate required results for lint, format verification, type checking, and tests using the documented commands

#### Scenario: Contract test fails
- **WHEN** a change violates a documented endpoint behavior
- **THEN** the test result is red and the pull request cannot merge

### Requirement: Protected main branch
The public repository SHALL protect `main`, require the four current quality results, require pull-request review flow, and prevent direct contributor pushes after protection is enabled.

#### Scenario: Required check is red
- **WHEN** any required quality result is failing or missing
- **THEN** GitHub reports the pull request as blocked from merging

#### Scenario: All required checks are green
- **WHEN** every required quality result succeeds and all configured review requirements are met
- **THEN** GitHub permits the pull request to merge through the configured strategy

### Requirement: Repository-specific agent rules
The repository SHALL provide a concise agent-readable rules file with `Stack`, `Commands`, `Conventions`, and `Never` sections plus `Allowed`, `Ask first`, and `Never` permission tiers.

#### Scenario: Agent begins repository work
- **WHEN** an assistant reads repository guidance
- **THEN** it can identify the supported stack, exact checks, coding conventions, prohibited product actions, and operations requiring user approval

### Requirement: Secret-safe configuration
The repository SHALL ignore local environment files, provide an example containing every supported variable with no secret values, and contain no credentials in the submitted tree or reachable Git history.

#### Scenario: Fresh configuration
- **WHEN** a contributor prepares local configuration
- **THEN** every required variable is discoverable from `.env.example` without revealing a credential

#### Scenario: Secret audit
- **WHEN** the repository tree and reachable history are scanned for known credential patterns
- **THEN** no live or historical credential is found

### Requirement: Capped model budget policy
The README and AI log SHALL name the intended model integration policy, state a numeric per-lab spending cap, and state that unit and contract tests never perform real model calls.

#### Scenario: Reviewer checks model-cost controls
- **WHEN** a reviewer reads the repository documentation
- **THEN** the spending cap and no-real-model-test rule are explicit even though PA#2 does not yet call a model

### Requirement: Quality-gate evidence trail
The root evidence file SHALL link the public repository, protected-branch settings evidence, a pull request blocked by a red contract test, the repair commit that made it green, the tag CI run, and the deliberate contract-breaking run.

#### Scenario: Lecturer audits the gate
- **WHEN** the lecturer opens `PA2.md`
- **THEN** every required item resolves to specific public evidence rather than an unsupported claim

### Requirement: Submission state
The submitted commit SHALL be tagged `pa2`, the tag SHALL exist on the public remote, and a repository archive including `.git` SHALL use the required student-ID and self-assessed-total filename.

#### Scenario: Submitted revision is reproduced
- **WHEN** the lecturer checks out tag `pa2` and follows the README
- **THEN** the four required checks run against the exact self-assessed revision

#### Scenario: Submission archive is inspected
- **WHEN** the archive is extracted
- **THEN** it contains the repository, `.git`, `PA2.md`, `AI-LOG.md`, and `SELF_ASSESSMENT_REPORT.md`

### Requirement: PA5 public release identity and availability

The PA#5 release SHALL remain public over HTTPS and serve the exact pushed `pa5` commit through December 30, 2026, 22:00 Asia/Saigon. A non-cacheable version endpoint or footer SHALL expose the commit hash. Release documentation SHALL use the December 23, 2026, 22:00 deadline and December 24–30 marking window.

#### Scenario: The examiner identifies the running revision

- **WHEN** the version response is compared with the public tag's peeled commit during the marking window
- **THEN** the full hashes agree and the application and marking accounts remain usable

#### Scenario: Main contains fixes newer than the existing tag

- **WHEN** maintainers prepare the release handoff
- **THEN** they record the difference and obtain an explicit release decision rather than claiming that main, the tag and previously measured revisions are identical

#### Scenario: Availability evidence is incomplete

- **WHEN** the team has verified the public hash and role accounts before the marking window
- **THEN** the report identifies the observation time and leaves both examiner visits and the independent load rerun unconfirmed until their results are available

### Requirement: PA5 operational runbook

Root `PA5.md` SHALL identify the public URL, version endpoint, deployment command or documented host steps, configuration locations, rollback, relied-on FAQ entries, observability tools, SLO and alert, exact container load command, `load/RESULT.md`, post-mortem and walkthrough recording. It SHALL distinguish retained historical evidence from current release verification.

#### Scenario: A maintainer follows the release documentation

- **WHEN** the maintainer reviews setup and recovery using separately provisioned operator configuration
- **THEN** the runbook identifies the expected revision, environment configuration boundaries and previous release without revealing live credential values

#### Scenario: The worker uses a provider override

- **WHEN** a maintainer checks the recovery steps for a worker with a model configuration overlay
- **THEN** the runbook distinguishes the application revision from the active provider settings and identifies how to restore the previous configuration without exposing credentials

### Requirement: Continuous post-tag fallback recording

The release SHALL provide an accessible continuous recording of at most 10 minutes, made after tagging `pa5`, showing all six rubric walkthrough steps on the public URL with the cited FAQ behavior. `PA5.md` SHALL link the actual recording; a reserved or unavailable URL SHALL NOT count as evidence.

#### Scenario: The recording is checked before handoff

- **WHEN** an examiner opens its link without a team member's private session
- **THEN** the complete public six-step flow is viewable, its revision and post-tag timing are identifiable, and it does not disclose passwords, tokens or private credential files

#### Scenario: The live revision differs from the submitted tag

- **WHEN** the service shows a different commit during marking
- **THEN** the team identifies the post-tag recording as the fallback for the walkthrough and observability criteria and excludes fixes deployed after the deadline from its claims

### Requirement: PA5 private archive handoff

The owner-managed zip SHALL include `.git`, `PA5.md`, `AI-LOG.md`, `SELF_ASSESSMENT_REPORT.md` and marking-only `ACCESS.md`. The access file SHALL remain ignored and uncommitted and contain accounts for every required role, a second student, load accounts and read-only observability access. Live model credentials and real personal passwords SHALL NOT enter Git or the archive.

#### Scenario: The owner prepares the submission archive

- **WHEN** one member packages the repository for submission from their student university account
- **THEN** the zip is named `23120045-23120124-23120175_<total>.zip`, includes the private marking handoff and contains no committed access file or live model secret; the agent does not read or submit those credentials

#### Scenario: The load image is built from extracted files

- **WHEN** the examiner builds the supplied load container from the extracted archive
- **THEN** its non-root user can read the runner and workload fixtures without host mounts or elevated privileges

### Requirement: PA5 six-criterion evidence and calibrated assessment

Self-assessment SHALL cover deployment (10), publishing/appeals/live results (20), observability (20), load (20), post-mortem (20) and AI log (10), with evidence for every claim, a matching total and a short limitations section. It SHALL NOT claim future examiner results or represent unexecuted checks, old revisions or missing artifacts as current proof.

#### Scenario: A measurement or recording is missing

- **WHEN** the team assigns its claimed score
- **THEN** the missing evidence and revision limitation remain visible, and the archive total agrees with the six-row assessment rather than assuming full marks

### Requirement: PA5 assistant decisions and measured model cost

`AI-LOG.md` SHALL cover deployment, dashboards/alerts, load scripting and post-mortem with actual tool use and concrete Changed/Rejected decisions. It SHALL include a caught assistant mistake and the check or log that exposed it, identify the production model and report an actual lab cost from metrics with unknown usage disclosed.

#### Scenario: A developer-tier provider charges zero

- **WHEN** metrics and the configured pricing ledger show zero measured charge
- **THEN** the log states the model, lab, pricing basis and observed zero cost without inventing missing tokens or presenting a general estimate as a measurement

### Requirement: PA5 verification preserves existing safety gates

PA#5 acceptance SHALL retain required repository checks, isolated sandbox attack coverage, immutable evaluation labels and fake-model unit/contract tests. Paid assessment runs, external deployment, API contract changes, new runtime dependencies and private handoff handling SHALL require their applicable separate owner authorization; merging planning documents SHALL NOT authorize them.

#### Scenario: A proposal-only PR is merged

- **WHEN** all configured merge requirements permit its merge
- **THEN** only planning changes are merged, the existing release and safety controls remain intact, and no paused or unexecuted model assessment is claimed as passing evidence
