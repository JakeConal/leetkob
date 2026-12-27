# Run locally

## Docker Compose

See the [Docker Compose quick start](../README.md#run-locally-with-docker-compose)
for the startup command and demo sign-ins. This stack uses a separate database
volume from the hot-reload launcher below.

Set `LOCAL_WEB_PORT` if port 3000 is occupied. The worker defaults to Docker socket group 0.
If your Linux engine assigns a different group, set `DOCKER_GID` to the numeric group
from `stat -c '%g' /var/run/docker.sock` when running Compose.

Open the web app on `http://localhost:3000` or `http://127.0.0.1:3000`. The local
launchers accept both names on the configured web port and proxy API calls
through the web app.

Use `docker compose logs -f` to follow the stack logs.

Verification and invitation emails are captured in the local inbox. List
messages with `docker compose exec mail-dispatcher ls -t /inbox`, then open the
message with `docker compose exec mail-dispatcher cat /inbox/<filename>.txt`
and follow the link in its text. The files contain single-use local links.

## PA6 offline E2E

Use Node.js 22.13+, Git, a local Linux Docker engine with Landlock on
`/var/run/docker.sock`, and Compose v2 or later. Use the socket group setting above
if required. The runner uses `/usr/bin/git` and a fixed Docker CLI installation path
(system, Homebrew, Docker Desktop or OrbStack). The first install and image builds need network access.

```sh
npm ci --ignore-scripts
npx playwright install chromium --only-shell
npm run test:pa6
```

The runner binds only the web app at `127.0.0.1:31962`. Set `PA6_WEB_PORT` to another
free port if needed. Run from a clean checkout to match the full Git SHA against
`/version`. A dirty tree explicitly tests an unversioned build.
The test uses its own PostgreSQL volume, local synthetic accounts and worker.
It uses the same sandbox image tags as local development. Avoid rebuilding them
during a run. The worker must use `MODEL_OFF=1` and the isolated analyzer.

1. [Start the stack](pa6/run.mjs), run the existing five C++ scenarios and check
   that an administrator can inspect the lab and queue but cannot decide or publish.
2. [Sign in through Chromium](pa6/flow.mjs) with six separate browser contexts.
   The assigned TA imports both JSON files in the [lab form](pa6/ui.mjs).
   The two students submit with the worker stopped. Both pages must reach
   Accepted after restart without another submission or a page reload.
   The other TA must see Not found for the lab and queue. The administrator
   inspects the queue and judge status with no editing controls.
3. Wait for the real deadline. The form uses whole minutes, so the submission
   window lasts 30–90 seconds. The TA reviews four findings, cites source lines,
   and confirms Publish. The second student sends two appeals. The TA accepts
   one and rejects the other. Check the reasons and grades after reload.
   The observer filters the dashboard and inspects the second submission's trace,
   structured logs, SLO and alert history. Additional same-session API checks
   verify denials, replay, privacy and one sandbox run per submission.
4. The [worker checks](pa6/worker-checks.mjs) compare both Q1 jobs before and
   after restart and again after a second restart. Both traces must show offline
   processing. The DeepSeek check must reject this evidence. In a second lab,
   compare the two D1 submissions, the TA findings and local worker log IDs.
5. Check the exit status and console output. The runner removes its temporary
   account copies, project containers, project images and volumes on exit.
   The seed report lives only in the disposable volume. If forcibly interrupted,
   use the exact project name printed at startup to identify leftover resources.

This separate local command does not run on every PR. It exercises the offline
semantic fallback. The paid provider, the dev evaluation, sandbox attack suite,
and a live deployment require their own evidence.

## Browser regression

Use the repository's pinned Playwright and Chromium installation from the [E2E setup](#pa6-offline-e2e).
From a clean checkout, build the web app and start it on loopback. These tests intercept
the browser's API requests. Point the server proxy at an unused local port as a precaution.

```sh
PA3_API_ORIGIN=http://127.0.0.1:1 npm run build --workspace @leetkob/web
PA3_API_ORIGIN=http://127.0.0.1:1 npm run start --workspace @leetkob/web -- --port 31061
```

In a second shell at the repository root, run the suites serially against that server.

```sh
npm run test:browser
```

For another port, set `BROWSER_TEST_ORIGIN=http://127.0.0.1:31874` in the test shell
and match the server port. The shared origin takes precedence over the older suite-specific
variables. Only a loopback HTTP origin is accepted. Stop the server with Ctrl+C afterwards.
Use [the Compose E2E](#pa6-offline-e2e) to check actual API permissions, persistence and worker recovery.

For the Go integration suite, supply a disposable local `POSTGRES_URL` and run `npm test`.
The lab authoring test reads the pinned `evaluation/official` directory by default.
An explicit `LEETKOB_OFFICIAL_DIR` selects another copy with the same required hashes.
A missing or modified input fails the test. A run without PostgreSQL can still skip integration tests.

## Run with Next.js hot reload

```bash
./scripts/run-local.sh
# equivalent: npm run dev:local
```

Open **http://127.0.0.1:3000/live**. The script runs the Go API on port
8080, a separate judging worker, and Next.js in development mode on your
machine. Docker supplies PostgreSQL on port 5545 and the existing isolated
C++ execution/analyzer images. It does not build application Docker images.

Prerequisites: Linux/WSL, Bash, Node.js 22.13+, npm, Go 1.27.5, and a running
Docker Engine with Compose. The launcher detects the snap Go installation if
the default `go` is older; `LOCAL_GO_BIN` can select another installation.
It runs `npm ci --ignore-scripts` only if workspace dependencies are missing
and builds the sandbox/analyzer images only if they are not already present.
Those first-time setup steps need network access.

The default seed provisions five synthetic accounts and two classes, creates
eight labs through the API, and submits five C++ fixtures through the web
proxy. Passwords and direct lab links are saved in
**`.local-dev/v2/state.json`** (gitignored, mode 0600). No real student data is used.

| Email                                | Role               |
| ------------------------------------ | ------------------ |
| `admin@assessment.leetkob.test`      | Admin, no class    |
| `ta-a@assessment.leetkob.test`       | TA for Class A     |
| `ta-b@assessment.leetkob.test`       | TA for Class B     |
| `student-a1@assessment.leetkob.test` | Student in Class A |
| `student-a2@assessment.leetkob.test` | Student in Class A |

Seed scenarios cover compliant merge sort, a forbidden library call, a
prompt-injection comment, WA, CE, an empty queue, an expired deadline and
another class's lab. Repeated seeding reuses IDs and keeps existing passwords
and review decisions. Keep the state file and generated `.local-dev/v2/database-password` with the database volume.

```bash
./scripts/run-local.sh --smoke  # also verify the real judge/check/review flow
./scripts/run-local.sh --smoke --resubmit  # rerun fixtures after a worker/checker change
./scripts/run-local.sh --no-seed
npm run seed:local              # reapply data while the launcher is running
npm run test:local
```

Press **Ctrl+C** in the launcher terminal to stop its API, worker, web process
and database container. The database volume and seed state remain for the next
run. Logs are under `.local-dev/v2/logs/`. A lock prevents duplicate launches,
and occupied API/web ports produce an error without stopping another process.
Open verification and invitation messages in `.local-dev/v2/inbox/` to use
their links.

`--resubmit` creates a new submission for each fixture, preserving previous
results in history. Normal startup reuses the last seeded submissions.

Optional ports, used by both the launcher and its seed command:

```bash
LOCAL_WEB_PORT=3300 LOCAL_API_PORT=8180 LOCAL_POSTGRES_PORT=5545 ./scripts/run-local.sh
```

If re-seeding separately with custom ports, pass those same variables to
`npm run seed:local`. With `--no-seed`, no account manifest is created on a
fresh database; use the normal launch or seed command to provision accounts.

The API and web bind to loopback, and the database uses its own
`leetkob-local-v2` Compose project and volume. Application processes receive an
explicit local environment; existing model keys and production database URLs
are not forwarded. `MODEL_OFF=1` uses the current worker's offline semantic adapter, which returns `unsure` for TA
review, with no paid requests. Hard rules and C++ judging still use the real
isolated containers. The seed is for local testing, separate from coursework
evaluation data or deployment evidence. Browser interaction and visual checks
remain manual; `--smoke` tests HTTP end to end.

The v2 local state directory and Compose project are separate from earlier
prototype checkouts, whose database schema differs. Neither is migrated or
deleted by this launcher. The local analyzer is built from the existing
checker image and runs under the same sandbox controls as compilation.
