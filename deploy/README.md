# PA#3 deployment proposal and runbook

Status: **proposal, not a deployment.** No cloud account, VM, DNS record,
certificate, provider resource or spend was created while preparing this
directory. External deployment and any spend still require the explicit
owner authorization listed at the end of this file.

Prepared 2026-11-24 for issue #38 task 8.2. The only execution evidence in
this file is the loopback verification recorded under
[Local verification](#local-verification); every external step is a
procedure to run only after approval.

## Contents

- [What runs](#what-runs)
- [Worker Docker constraint](#worker-docker-constraint)
- [Files](#files)
- [Provisioning once authorized](#provisioning-once-authorized)
- [First boot](#first-boot)
- [Health checks](#health-checks)
- [Restart and recovery](#restart-and-recovery)
- [Rollback](#rollback)
- [Backup and restore](#backup-and-restore)
- [Free hosting comparison](#free-hosting-comparison)
- [Recommendation and spend proposal](#recommendation-and-spend-proposal)
- [Local verification](#local-verification)
- [Authorization checklist](#authorization-checklist)

## What runs

Three application processes plus PostgreSQL and an optional TLS
terminator. The API never judges inline, the worker drains the durable
queue, and student code executes only in the qualified sandbox image.

| Service    | Image                                         | Host exposure            | Responsibility                                                  |
| ---------- | --------------------------------------------- | ------------------------ | --------------------------------------------------------------- |
| `postgres` | `postgres@sha256:eb63372c…41e1a` (18.7)       | `127.0.0.1:5433` (local) | Durable sessions, labs, submissions, jobs, verdicts             |
| `api`      | `leetkob-backend:pa3` → `cmd/api`             | `127.0.0.1:8080`         | `/healthz`, `/v2` auth/classes/labs/submissions/reviews         |
| `worker`   | `leetkob-backend:pa3` → `cmd/worker`          | none                     | Leases jobs, runs `leetkob-sandbox:pa3`, commits fenced results |
| `web`      | `leetkob-web:pa3` (Next.js production server) | `127.0.0.1:3000`         | Sign-in and the same-origin `/v2` proxy to `http://api:8080`    |
| Caddy      | host package (proposal)                       | `:80`/`:443`             | TLS termination and the only public entry point                 |

The compose file publishes only loopback ports. Public traffic must reach
the web origin through a TLS terminator; the API, worker and database are
never published on the internet. `WEB_ORIGIN` must equal the exact browser
origin (`http://127.0.0.1:3000` locally, `https://<PUBLIC_HOST>` publicly)
and `SECURE_COOKIES=1` is required behind HTTPS.

## Worker Docker constraint

The worker does **not** embed a Docker daemon and the deployment must not
add Docker-in-Docker. `internal/sandbox/container.go` executes the fixed
Docker CLI argument vector for each compile and run, and the controller's
only host path is a disposable work directory bind-mounted at `/work`.
The worker therefore needs:

1. a reachable Docker daemon (`/var/run/docker.sock` here);
2. the `docker` CLI in the worker image (provided by `docker:29-cli`);
3. the qualified `leetkob-sandbox:pa3` image already loaded on that daemon;
4. the qualified `leetkob-analyzer:pa3` image already loaded on that daemon;
5. a work directory that is the **same absolute path on the host and
   inside the worker container**.

Point 4 is the subtle one. The worker calls the _host_ daemon, which
resolves the bind source on the host filesystem, not inside the worker
container. A named volume or a different container path would make the
sandbox see an empty `/work`. The compose file therefore mounts
`${LEETKOB_WORK_DIR}` at the identical path and sets `TMPDIR` to it.

Why the free PaaS tiers cannot host this: Fly Machines, Render, Railway
and Koyeb run your container inside their own microVM/container runtime.
They expose no Docker socket, and nested Docker would require a privileged
container they do not offer (free or otherwise). Putting a daemon inside
the worker would either fail or weaken the isolation boundary the PA#3
attack suite proves. The worker must run on a VM where the owner controls
the daemon.

The deployment default is `MODEL_OFF=1`: the checker makes no provider
call, reads no credential and reserves no budget. The worker invokes the
fixed `/usr/local/bin/analyze-isolated` relay for hard rules; semantic
constraints are recorded `unsure`. The relay uses `leetkob-analyzer:pa3`
on the same host Docker daemon, with no network or host mounts. Build that
image from the exact revision before starting the stack. Do not flip to a
live model run without separate paid-model authorization.

Security consequences, stated plainly:

- `/var/run/docker.sock` is root-equivalent on the host. A compromise of
  the worker process is a host compromise. Keep the worker image minimal,
  do not add unrelated tooling, and do not expose the socket to the web or
  API containers.
- Student code never sees the socket. It runs in the sandbox with
  `--network none`, no host environment, a read-only root and no
  capabilities; the attack suite is the evidence for that boundary.
- Do not add `privileged: true`, a Docker-in-Docker sidecar, or a
  caller-supplied image to make deployment easier. Those are release
  blockers, not configuration choices.

`group_add` grants the worker only the socket's numeric group; it does not
run as root. Find the host group with:

```bash
stat -c '%g' /var/run/docker.sock
```

## Files

| Path                        | Purpose                                                            |
| --------------------------- | ------------------------------------------------------------------ |
| `deploy/docker-compose.yml` | Four long-running services plus a `tools`-profile provisioner      |
| `deploy/Dockerfile.backend` | One Go image for `api`, `worker`, `provision`, `checker`           |
| `deploy/Dockerfile.web`     | Next.js production image (build from the repository root)          |
| `deploy/*.dockerignore`     | Small build contexts; excludes host caches, `.git` and other app   |
| `deploy/.env.example`       | Placeholders only; copy to gitignored `deploy/.env`                |
| `deploy/Caddyfile`          | Optional public TLS front door; not part of the local verification |
| `deploy/README.md`          | This runbook and proposal                                          |

## Provisioning once authorized

Do these only after the owner approves the items in the
[authorization checklist](#authorization-checklist). They create external
resources and are not performed by this repository.

1. **Create the tenancy.** Oracle Cloud Always Free, owner's home region,
   without upgrading to Pay As You Go. Use a dedicated compartment
   (`leetkob-pa3`). Do not add paid services.
2. **Network.** One VCN with a public subnet and an internet gateway.
   Security list/NSG: inbound 22 from the owner's address only; inbound
   80/443 from the internet; **no** inbound 3000, 8080 or 5432. Outbound
   as needed for image pulls and package updates.
3. **Compute.** One `VM.Standard.A1.Flex` instance, 2 OCPU / 12 GB (the
   Always Free A1 allowance after 2026-06-15), Ubuntu 24.04, 100 GB boot
   volume (within the 200 GB block allowance). Attach a public IPv4.
   Capacity may be unavailable in the chosen availability domain; retry
   later or ask the owner to choose another region. Do not silently switch
   to a paid shape.
4. **Name and TLS.** Point an owner-controlled DNS name (or a free DDNS
   name) at the public IP. A bare IP cannot get a publicly trusted
   certificate. Install Caddy on the host and use `deploy/Caddyfile` with
   `PUBLIC_HOST` and `LEETKOB_WEB_UPSTREAM=127.0.0.1:3000`. Caddy obtains
   and renews the certificate. Domain registration is an owner-supplied
   asset and is **not** included in the $0 ceiling if a new domain must be
   bought.
5. **Host hardening.** SSH keys only (owner-held), disable password SSH,
   `ufw` default-deny inbound except 22/80/443, unattended upgrades, a
   non-root deploy user, Docker Engine from the distribution or Docker's
   official repository. Do not copy a developer's `~/.ssh` or Docker
   config to the host.
6. **Checkout the submitted tag.** Clone the exact `pa3` revision. Do not
   deploy a dirty working tree. Build the sandbox image from that revision
   on the target architecture (the image is multi-arch; the Oracle VM is
   ARM64):
   `docker build --tag leetkob-sandbox:pa3 apps/backend/sandbox`.
   Run the tag sandbox attack suite on the target host before judging real
   submissions; the tag CI job runs on amd64 GitHub runners, so the ARM64
   artifact needs its own qualification. This is a release blocker if it
   is skipped.
7. **Configure.** `cp deploy/.env.example deploy/.env` and set a synthetic
   database password, `WEB_ORIGIN=https://<PUBLIC_HOST>`,
   `SECURE_COOKIES=1`, `LEETKOB_WORK_DIR=/srv/leetkob/work`, and the
   socket gid. `deploy/.env` stays on the host and is never committed.
8. **Work directory ownership.** Create the host directory before first
   start, owned by the worker uid/gid:
   `sudo install -d -m 0750 -o 1000 -g 1000 /srv/leetkob/work`.
   If the directory is created by Docker as root, the worker cannot create
   sandbox work directories and jobs fail with
   `mkdir …: permission denied`. This is not a sandbox escape; it is a
   first-boot ownership mistake.
9. **Start and provision.** Build the backend/web images, `up -d`, then run
   the provisioner once. Migrations are automatic (see below).
10. **Record evidence only after it exists.** Put the live URL, the five
    synthetic account emails, the actual tag CI run URL and the
    walkthrough recording into `PA3.md` after those things are real. Do
    not pre-fill a URL, provider request ID, cost record or CI result.

## First boot

From the repository root on the host:

```bash
# 1. Synthetic database password and deployment settings (never committed).
cp deploy/.env.example deploy/.env
$EDITOR deploy/.env

# 2. Persistent work root, same path in the worker (see above).
sudo install -d -m 0750 -o 1000 -g 1000 /srv/leetkob/work

# 3. Qualified execution image from this exact revision, on this host arch.
docker build --tag leetkob-sandbox:pa3 apps/backend/sandbox

# 4. Qualified hard-rule analyzer from this exact revision.
docker build --tag leetkob-analyzer:pa3 apps/backend/analyzer

# 5. Backend and web images.
docker compose -f deploy/docker-compose.yml build api web

# 6. Start. PostgreSQL becomes healthy first, then API and worker, then web.
docker compose -f deploy/docker-compose.yml up -d

# 7. Provision the five synthetic accounts, two classes and memberships.
docker compose -f deploy/docker-compose.yml --profile tools run --rm provision
```

Migrations are automatic and additive. `cmd/api` and `cmd/worker` both run
`postgres.Migrate` at startup and record versions in `schema_migrations`;
`cmd/provision` does the same. The worker waits for the API to be healthy,
so the first migration pass finishes before job leasing. There is no
separate migrate command and no destructive migration path. Re-running any
of them is a no-op for an existing schema.

`provision` prints each newly created password **once**. Store them in the
owner's password manager; only Argon2id hashes are stored. A repeated run
never resets a password, so a lost password means recreating that synthetic
account deliberately, not re-running provision.

## Health checks

Loopback checks on the host:

```bash
# API: 200 only when the configured PostgreSQL store answers.
curl -fsS http://127.0.0.1:8080/healthz
# {"status":"ok"}

# Web: the sign-in route is reachable.
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/sign-in
# 200

# Compose state: postgres/api/worker/web healthy; only loopback ports published.
docker compose -f deploy/docker-compose.yml ps

# Worker process and socket reachability (same test as its healthcheck).
docker compose -f deploy/docker-compose.yml exec worker \
  sh -c 'docker info >/dev/null && kill -0 1 && echo worker-ok'
```

The API health contract is store-aware: with PostgreSQL stopped,
`/healthz` returns the documented `503 application/problem+json`
(`https://leetkob.example/problems/unavailable`), and it returns to `200`
after the store restarts. The worker has no HTTP endpoint: its healthcheck
is "Docker daemon reachable and PID 1 alive". A healthy worker does **not**
by itself prove jobs are progressing; check the queue:

```sql
SELECT kind, state, count(*), max(attempt)
FROM jobs
GROUP BY kind, state
ORDER BY kind, state;

SELECT state, count(*) FROM submissions GROUP BY state;
```

Investigate, do not paper over:

- a growing `pending` row for one submission with a rising `attempt`
  count means the worker is leasing and releasing it (for example an
  unsupported job kind, or a queue it cannot process);
- a `failed` job is intentionally visible and never becomes a student
  verdict. Fix the infrastructure cause and take a fresh submission; do
  not rewrite verdict rows;
- `/healthz` returning 503 while the process is up points at the database,
  not at the web tier.

Public check after Caddy is running:

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://<PUBLIC_HOST>/sign-in
```

## Restart and recovery

All services use `restart: unless-stopped`. Docker restarts them after a
host reboot once the Docker service is enabled (`systemctl enable docker`).
Volumes survive `docker compose down`; only `down -v` deletes the database
and must never be used in production.

| Situation                            | Action and expected result                                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| API crash/restart                    | Docker restarts it; `/healthz` stays 503 until PostgreSQL answers, then 200. In-flight requests are bounded by a 10 s drain.                                 |
| Web crash/restart                    | Docker restarts it; sign-in returns 200. The proxy is stateless.                                                                                             |
| Worker graceful stop                 | `docker compose stop worker` (or SIGTERM) stops leasing, finishes/releases the current job, and logs `worker shut down cleanly`. `stop_grace_period` is 2 m. |
| Worker hard kill / host reboot       | The 30-minute lease (`WORKER_LEASE_SECONDS=1800`) expires. Another worker (or the restarted one) re-leases under a higher attempt fence.                     |
| Duplicate delivery / late commit     | `CommitJudgeResult` checks the live lease and attempt; a stale attempt gets `ErrStaleFence` and cannot duplicate or replace rows.                            |
| Sandbox/store infrastructure failure | `FailJob` increments the bounded failure count. After `WORKER_MAX_FAILURES=3` the job stays visibly `failed`; it is never turned into WA/RE.                 |
| Bad worker image                     | Roll back the image (see below); jobs already done are unaffected. A queued job is re-leased by the old worker.                                              |
| Database restart                     | API returns 503 while unavailable; worker retries connections. Verify `/healthz` returns 200 and queue counts move again.                                    |
| Disk full                            | Ingestion and PostgreSQL writes fail visibly. Check `df -h`, Docker logs and volume usage; do not delete the volume to reclaim space.                        |

Recovery commands:

```bash
docker compose -f deploy/docker-compose.yml restart api
docker compose -f deploy/docker-compose.yml restart worker
docker compose -f deploy/docker-compose.yml logs --tail=100 worker
docker compose -f deploy/docker-compose.yml ps
```

The automated recovery evidence is in `apps/backend/README.md`
(`TestStopSubmitRestartStoresExactlyOneVerdictSet`,
`TestLateAttemptAfterLeaseExpiryCannotCommit`,
`TestTwoWorkersJudgeOneSubmissionExactlyOnce`). The local verification below
repeats the stop/submit/start and graceful-restart parts against the real
worker and sandbox. The 30-minute lease expiry was not re-run manually;
it is covered by those integration tests.

## Rollback

Images are the rollback unit. Pin a tag or digest per release and keep the
previous pair on the host:

```bash
# Current release tags (example naming, chosen by the owner).
leetkob-backend:pa3@sha256:<digest>
leetkob-web:pa3@sha256:<digest>
leetkob-sandbox:pa3@sha256:<digest>

# Roll back application images without touching the database.
LEETKOB_BACKEND_IMAGE=leetkob-backend:<previous> \
LEETKOB_WEB_IMAGE=leetkob-web:<previous> \
WORKER_SANDBOX_IMAGE=leetkob-sandbox:<previous> \
  docker compose -f deploy/docker-compose.yml up -d --no-build
```

Rules:

- **Schema is additive only.** Every migration is `CREATE … IF NOT
EXISTS`; there is no destructive migration path. An older application
  image can run against a newer additive schema, which is what makes
  image-only rollback safe.
- **Do not roll the schema backwards.** If a migration itself is wrong,
  ship a forward, additive fix; do not drop tables or rewrite durable data.
- **Never `down -v`** to "reset" a production database. To rebuild an
  empty environment, use a separate compose project name and volume.
- **Restore is a last resort and needs explicit owner approval.** A
  database restore can destroy newer student data. Take a dump first, state
  the data-loss window, and restore only with the owner present.
- Keep the previous images until the new release has survived a full
  judging cycle; then prune deliberately.

## Backup and restore

Synthetic accounts and submission data are still evidence for PA#3, so back
the database up even at $0:

```bash
# Compressed custom-format dump, written outside the repository.
docker compose -f deploy/docker-compose.yml exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > /srv/leetkob/backup-$(date +%F).dump

# Verify into a disposable database, never over the live one.
docker compose -f deploy/docker-compose.yml exec -T postgres \
  sh -c 'createdb -U "$POSTGRES_USER" restore_check'
docker compose -f deploy/docker-compose.yml exec -T postgres \
  sh -c 'pg_restore -U "$POSTGRES_USER" -d restore_check' \
  < /srv/leetkob/backup-YYYY-MM-DD.dump
```

Store backups outside the repository with owner-only permissions. A dump
contains password hashes and student source; treat it as sensitive, never
commit it, never paste it into an issue or an AI session.

## Free hosting comparison

Checked 2026-11-24 against provider documentation and 2026 pricing pages.
Free-tier terms change without notice; verify before provisioning. The
decisive column is **Docker daemon**, not CPU or RAM.

| Option                                | Free compute / database                                                                                                                     | Docker daemon for the worker?                                                    | Verdict for PA#3 → PA#4                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Oracle Cloud Always Free**          | 2× AMD E2.1.Micro (1 GB each); A1 Flex allowance now **2 OCPU / 12 GB** (1,500 OCPU-h + 9,000 GB-h/month); 200 GB block; 10 TB/month egress | **Yes.** Root VM, own daemon, full control                                       | **Recommended.** Enough RAM for Postgres + API + web + worker + one 512 MB compile. Caveats below.                                       |
| Google Cloud Always Free              | 1× e2-micro (2 shared vCPU / **1 GB**), 30 GB standard disk, **1 GB/month egress**, select US regions                                       | **Yes** (root VM)                                                                | Docker works but 1 GB is too small for the full stack plus a 512 MB sandbox compile. Egress is tiny. Fallback only, with swap, degraded. |
| Azure free account                    | 750 h/month B1s (1 vCPU / **1 GB**) for **12 months**, then billed; card required; move to pay-as-you-go within 30 days                     | **Yes** (root VM)                                                                | Not an always-free VM; 1 GB is tight; billing after 12 months. Not suitable for a $0 guarantee through PA#4.                             |
| AWS Free plan (new accounts)          | Up to $200 credits for **6 months**, then the account closes; no always-free EC2 for new accounts                                           | Yes on a VM, but only inside the credit window                                   | Time-boxed credits, not an always-free host. No.                                                                                         |
| Fly.io                                | Free allowance removed for new organisations; ~2 h compute / 7-day trial, then pay-as-you-go                                                | **No.** Machines are microVMs with no Docker socket; no privileged/nested Docker | No.                                                                                                                                      |
| Render                                | Free web service only (512 MB, 0.1 CPU, sleeps after 15 min); free Postgres **expires after 30 days**; background workers are paid          | **No.** Managed container runtime, no daemon                                     | No.                                                                                                                                      |
| Railway                               | $5 one-time 30-day trial, then $1/month credit; services sleep; no custom domain on free                                                    | **No**                                                                           | No.                                                                                                                                      |
| Koyeb                                 | One free 512 MB web service, scale-to-zero; free Postgres limited to **5 active hours/month**; card required                                | **No.** No worker services, no daemon                                            | No.                                                                                                                                      |
| Owner workstation + Cloudflare Tunnel | $0 if the owner already has an always-on machine and network                                                                                | **Yes** (local Docker)                                                           | Honest fallback only: availability depends on that machine, power and network; not a guaranteed public service.                          |

Why Docker-in-Docker is not an escape hatch: a worker that starts its own
daemon needs a privileged container, host cgroups/devices and usually
`/var/lib/docker`; the free PaaS runtimes do not grant that. Even where a
paid platform offers privileged containers, it re-introduces the exact
host-takeover risk the sandbox design avoids. The sandbox must talk to a
daemon the owner controls on a VM.

Sources checked for this table:

- Oracle Always Free: <https://docs.oracle.com/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm>
- Google Cloud free tier: <https://cloud.google.com/free/docs/free-cloud-features>
- Azure free services: <https://azure.microsoft.com/en-us/pricing/free-services>
- AWS Free Tier: <https://aws.amazon.com/free/>
- Fly.io pricing: <https://fly.io/pricing>
- Render free tier: <https://render.com/docs/free>
- Railway free plan: <https://docs.railway.com/pricing/free-plan>
- Koyeb pricing: <https://www.koyeb.com/pricing>
- Cloudflare Tunnel: <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/>

Free-tier terms can change at any time; the links are the authority, not
this table.

## Recommendation and spend proposal

**Primary:** Oracle Cloud Always Free, one `VM.Standard.A1.Flex` instance
in the owner's home region.

| Item              | Proposed value                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| Provider / region | Oracle Cloud Infrastructure, Always Free tenancy, owner-selected home region                        |
| Compute           | 1× `VM.Standard.A1.Flex`, **2 OCPU / 12 GB**, Ubuntu 24.04                                          |
| Storage           | 100 GB boot volume (inside the 200 GB Always Free block allowance)                                  |
| Network           | 1 public IPv4, 10 TB/month egress allowance, no load balancer                                       |
| Database          | PostgreSQL 18.7 container on the same VM; no managed database                                       |
| TLS / DNS         | Caddy with automatic certificates; owner-supplied domain or free DDNS name                          |
| Duration          | **2026-11-25 (PA#3 deadline) through the PA#4 marks release.** Review checkpoint 2026-12-31.        |
| Spend ceiling     | **USD 0.00.** No Pay-As-You-Go upgrade, no paid shape, no extra block volume, no managed database.  |
| Approval          | Explicit owner approval of the account, region, VM, DNS/TLS and the $0 ceiling before provisioning. |

Caveats, stated honestly:

- **ARM64.** Oracle A1 is ARM. The pinned base images publish
  `linux/arm64` variants (checked: Debian trixie-slim, `golang:1.27.4`,
  `node:22-alpine`, `docker:29-cli`), so the stack should build, but the
  tag CI job runs on amd64 GitHub runners. Re-run the sandbox attack suite
  on the ARM64 host before judging; do not claim the amd64 run covers ARM.
- **Capacity.** A1 capacity is often unavailable in a home region. The
  owner may need to retry or pick another region; do not silently choose a
  paid shape.
- **Idle reclamation.** Oracle documents that idle Always Free compute may
  be reclaimed. Over a 7-day window the criteria include 95th-percentile
  CPU below 20 %, network utilization below 20 %, and (for A1) memory
  below 20 %. A quiet assessment service can look idle. Mitigations: keep a
  health/monitoring probe, investigate reclamation notices, and keep the
  compose artifacts and database backup so the service can be rebuilt.
  There is **no uptime guarantee**.
- **Free-tier changes.** Oracle halved the A1 Always Free allowance on
  2026-06-15 without a broad announcement. Treat any free allowance as
  revocable; the $0 ceiling is a constraint, not a contract with Oracle.
- **Single node.** One VM is a single point of failure (host, disk,
  network, certificate). This is acceptable for a course assessment
  service, not for a production SLA.
- **Card verification.** Oracle requires a payment method for identity
  verification. Staying inside Always Free should not charge it, but the
  owner must own that risk. Set a budget alert and check Cost Analysis
  weekly.
- **Domain.** A trusted TLS certificate needs a hostname. If the owner does
  not already own a domain, a free DDNS subdomain is the $0 option; buying
  a domain is an owner cost outside this ceiling.
- **Fallbacks are not free guarantees.** GCP e2-micro is too small for the
  full stack; a tunnel from the owner's workstation depends on that
  machine. If Oracle cannot sustain the service, the owner must choose
  between a degraded fallback and a separately authorized paid host. This
  proposal does not authorize either.

What would break the ceiling: upgrading to Pay As You Go, exceeding
2 OCPU/12 GB or 200 GB block, a second always-on A1 shape, egress over
10 TB/month, a paid managed database, a paid load balancer, or a purchased
domain. Any of those requires a new authorization with a new ceiling.

## Local verification

Environment: Linux amd64, Docker 29.5.3, Go 1.27.4, Node 22, pinned
PostgreSQL 18.7 image, locally built `leetkob-sandbox:pa3`. All values are
synthetic and loopback-only. `deploy/.env` is gitignored; it was created
from `deploy/.env.example` with the synthetic password
`synthetic-pa3-local-only` and `POSTGRES_PORT=5433` because another service
already listened on host port 5432. No secret from any provider was used.

### 1. Compose parses

```bash
docker compose -f deploy/docker-compose.yml config >/dev/null
# exit 0
```

The rendered config showed loopback bindings only
(`127.0.0.1:5433`, `127.0.0.1:8080`, `127.0.0.1:3000`), the pinned PostgreSQL
digest, healthchecks on all four services and `restart: unless-stopped`.

### 2. Images build

```bash
docker compose -f deploy/docker-compose.yml build api
# exit 0; leetkob-backend:pa3 (all four Go binaries in one image)

docker compose -f deploy/docker-compose.yml build web
# exit 0; leetkob-web:pa3 (production Next.js build)
```

The first web build failed because another in-flight change had just added
`apps/web/app/labs/[labId]/reviews/page.tsx` with a wrong relative import
(`../../../components/app-shell` from one directory too deep). That file
is outside this task's ownership. The owner of that route corrected it to
`../../../../components/app-shell`, and the retry built successfully.

A second issue was in this Dockerfile, not the app: `next start` was run
with `WORKDIR /app`, so Next looked for `/app/.next` while the build output
was `/app/apps/web/.next`. `Dockerfile.web` now sets `WORKDIR
/app/apps/web` and deletes any host `.next` cache before building, so the
image cannot ship a stale dev build. After that fix the production image
started and answered:

```text
docker compose ps web                       -> Up (healthy), 127.0.0.1:3000
GET /sign-in                                -> 200, <title>Sign in | LeeTKOB</title>
POST /v2/auth/login via the web container   -> 200, role=ta, csrfToken present
```

Finally, Dockerfile-specific `.dockerignore` files were added so the build
context contains only the source each image needs (no `.git`, host
`node_modules` or dev `.next`). Both images were rebuilt with them, and a
fresh `postgres`+`api`+`web` start from those images answered `200` on
`/sign-in` and `/healthz` before teardown.

### 3. Clean start and provisioning

```bash
docker compose -f deploy/docker-compose.yml up -d postgres api worker
docker compose -f deploy/docker-compose.yml --profile tools run --rm provision
```

Observed: PostgreSQL became healthy, the API applied the additive
migrations and logged `durable store configured; additive migrations
applied`, the worker logged `durable queue configured` and
`worker started`, and `docker compose ps` reported all three healthy. The
provisioner created the five synthetic accounts and printed each password
once (redacted here):

```text
PROVISIONED ACCOUNTS (synthetic assessment data only)
email                   role     class        password
admin@leetkob.local     admin    -            <printed once>
ta1@leetkob.local       ta       PA3 Class A  <printed once>
ta2@leetkob.local       ta       PA3 Class B  <printed once>
student1@leetkob.local  student  PA3 Class A  <printed once>
student2@leetkob.local  student  PA3 Class A  <printed once>
```

The first start on this host also demonstrated the work-directory
ownership failure: `/tmp/leetkob-work` was `root:root`, the worker
(uid 1000) could not `mkdir`, and the job exhausted its three
infrastructure retries with
`sandbox infrastructure failure (prepare work directory): mkdir …: permission denied`.
That is why the runbook creates the directory with the worker's uid
before first start. After `chown 1000:1000` and a fresh volume, judging
succeeded.

### 4. Sign in and author a lab through the web proxy

The first walkthrough used `next dev` on `127.0.0.1:3000` with
`GO_API_URL=http://127.0.0.1:8080`. After the production image was fixed,
the whole flow was repeated through the production `web` container on the
same port. Both used the Next.js same-origin proxy, never the API origin
directly:

```bash
curl -sS -c /tmp/leetkob-ta.jar -o /tmp/leetkob-ta-login.json \
  -H 'content-type: application/json' \
  -H 'origin: http://127.0.0.1:3000' \
  --data '{"email":"ta1@leetkob.local","password":"<printed once>"}' \
  http://127.0.0.1:3000/v2/auth/login
# HTTP 200; body: user.role=ta, csrfToken present; HttpOnly session cookie set

curl -sS -b /tmp/leetkob-ta.jar -c /tmp/leetkob-ta.jar \
  -H 'content-type: application/json' \
  -H 'origin: http://127.0.0.1:3000' \
  -H "x-csrf-token: <from login>" -H "idempotency-key: <32 hex>" \
  --data @/tmp/leetkob-lab.json \
  http://127.0.0.1:3000/v2/classes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/labs
# HTTP 201 Created; lab e7c89a76-e19a-41e9-a1d2-380ca8303d23, revision 1
```

The lab was a synthetic sum lab with three tests (two samples, one hidden)
and a 1 s / 256 MiB limit.

### 5. Queue, real worker, real sandbox, offline checker

Two submissions were used. The first proved stop/submit/start and restart
behaviour; the second was the final end-to-end run against the rebuilt
worker and the production web image.

**Queue and restart proof (first submission).** The worker was stopped
before submission, then started:

```bash
docker compose -f deploy/docker-compose.yml stop worker
# proxy login as student1@leetkob.local: HTTP 200
# POST /v2/labs/<lab>/submissions: HTTP 202
# {"state":"queued","id":"a1c703b3-9960-4477-a960-bb948fec6cae",...}

# Stored state while no worker ran:
# queued | pending | 0

docker compose -f deploy/docker-compose.yml start worker
# worker log: judging submission … attempt 1 … tests 3
```

That submission reached `judged` with `AC` on all three tests and exactly
three stored result rows. After `docker compose restart worker`, the judge
job stayed `done` with attempt `1` and the result count stayed `3 / 3`.
That image predated the concurrently landing checker wiring, so it also
left a `check` job re-leasing every two seconds (see the note below).

**Final end-to-end run (second submission, rebuilt worker).** The worker
was already running with `MODEL_OFF=1` and the production `web` container
was serving port 3000:

```bash
# POST /v2/labs/<lab>/submissions through the web proxy: HTTP 202
# {"state":"queued","id":"675e720e-9298-4338-996d-a38bd9395383",...}
```

Polling `GET /v2/submissions/<id>` through the proxy:

```text
poll 1..4 http=200 state=queued
poll 5    http=200 state=judged
{
  "state": "judged",
  "judge": {
    "verdict": "AC",
    "tests": [
      { "id": "01", "verdict": "AC", "timeMs": 591 },
      { "id": "02", "verdict": "AC", "timeMs": 550 },
      { "id": "03", "verdict": "AC", "timeMs": 2527 }
    ]
  }
}
```

Stored effect:

```text
check | done | 1
judge | done | 1
3 result rows | 3 distinct test IDs
0 model calls
```

The two constraints were recorded as `unsure` with required review:
`C1 hard-rule-unavailable` (no analyzer binary was bundled into the worker
image) and `C2 model-off`. That is the documented offline behaviour: no
student answer or deduction was guessed, and no provider was contacted.
After a further `docker compose restart worker`, both jobs stayed `done`
with attempt `1` and the result count stayed `3 / 3`; the restart did not
duplicate or replace verdicts. This is the real worker and the real
`leetkob-sandbox:pa3` image; no fake judge was substituted.

An earlier run against the pre-wiring backend image (built before the
concurrent checker task landed) left the `check` job re-leasing every two
seconds. Rebuilding the same compose service after the task landed and
restarting it completed that previously stuck job (`findings: 2`,
`modelCalls: 0`) and processed the fresh submission on attempt 1. This is
why the runbook requires a final build from the submitted tag, not a
long-running development image.

### 6. Health and recovery

```text
GET /healthz with PostgreSQL running        -> 200 {"status":"ok"}
GET /healthz with PostgreSQL stopped        -> 503 application/problem+json
                                               type .../problems/unavailable
GET /healthz after PostgreSQL restart       -> 200 {"status":"ok"}
```

The API container's healthcheck (busybox `wget` against `/healthz`) and the
worker's socket/process check both reported healthy in `docker compose ps`.

### 7. Teardown

```bash
docker compose -f deploy/docker-compose.yml down -v
rm -rf /tmp/leetkob-work /tmp/leetkob-*.json /tmp/leetkob-*.jar \
  /tmp/leetkob-*-csrf /tmp/leetkob-provision.txt /tmp/leetkob-lab-id \
  /tmp/leetkob-compose-config.yml
rm -f deploy/.env   # local synthetic settings only; never a production file
```

The `-v` is correct for this disposable loopback database; it is **not** a
production command.

### 8. Deferred (not verified locally)

- Oracle tenancy, VM, networking, public IPv4 and DNS: no account or
  external resource was created.
- Caddy/TLS/Let's Encrypt: `deploy/Caddyfile` was written but not run; no
  certificate or public hostname exists.
- ARM64 sandbox build and attack-suite qualification on the recommended
  A1 host. The local run is amd64; the tag CI job runs on amd64 runners.
  No tag CI run is claimed in this document.
- Manual 30-minute lease-expiry recovery. The graceful restart and
  stop/submit/start paths were exercised above; expiry is covered by the
  Go integration tests named in `apps/backend/README.md`.
- Live semantic/hard-rule checking. The deployed default is
  `MODEL_OFF=1`; analyzer bundling and any paid model run remain separate
  decisions.
- Public reachability, uptime and spend: no claim is made because nothing
  was deployed.

### Known blockers and tree-state notes observed during verification

These are properties of the concurrently changing worktree on 2026-11-24,
not of the deploy artifacts, and they must be resolved before any external
deployment:

1. **Build from the final tag, not this worktree.** The web image initially
   failed to build because another in-flight change had just added the
   reviews route with a wrong relative import. Its owner fixed it and the
   retry built. The backend image was also rebuilt mid-session after the
   checker wiring landed. A deployment must clone and build the exact
   submitted `pa3` tag; a mid-flight worktree is not evidence for the tag.
2. **Semantic checking remains offline-only.** `MODEL_OFF=1` is the compose
   default, so no provider call, credential read or model spend occurs;
   semantic findings remain `unsure` with required review. Supported hard
   rules use the isolated analyzer relay when the host has the qualified
   `leetkob-analyzer:pa3` image. No live service run has verified this updated
   compose configuration. Do not set `MODEL_OFF=0` or add a provider key
   without separate paid-model authorization.
3. **Analyzer host-image prerequisite.** The worker compose service now sets
   `WORKER_ANALYZER=/usr/local/bin/analyze-isolated`; the operator must build
   `leetkob-analyzer:pa3` from the exact revision onto the same daemon before
   startup. Missing-image behavior is not a successful hard-rule check.
4. **Concurrent worktree.** The repository changed under this verification
   (reviews route, checker wiring, worker code). Timestamps and image IDs
   in this file describe the verified run; they do not promise that a later
   tag has the same bytes. Re-run the local verification and the tag attack
   suite on the final tag.
5. **Next.js security advisory.** During the local run, Next.js 16.4.3
   stopped `next dev` with a security-advisory upgrade recommendation.
   `package.json` and dependency changes are outside this task; do not
   publish the deployment on that version without an owner-approved,
   re-tested upgrade. This is a real advisory, not a deployment artifact
   failure.

## Authorization checklist

The owner must explicitly approve all of the following before any external
step. Nothing here is implied by this document or by a green local check.

- [ ] Create or use an Oracle Cloud tenancy, select the home region, and
      accept the Always Free terms and payment-method verification.
- [ ] Create the VCN, subnet, internet gateway, security list and the one
      A1 VM (2 OCPU / 12 GB, 100 GB boot) with a public IPv4.
- [ ] Authorize DNS: the exact hostname, who controls it, and whether a new
      domain purchase is allowed (it breaks the $0 ceiling).
- [ ] Authorize Caddy/Let's Encrypt to obtain a certificate for that
      hostname.
- [ ] Confirm the **USD 0.00** ceiling, the 2026-11-25 start, the PA#4
      marks-release end date and the 2026-12-31 review checkpoint.
- [ ] Approve installing Docker Engine and running the host as a Docker
      host, including the root-equivalent socket trust boundary.
- [ ] Approve publishing ports 80/443 and restricting SSH to the owner's
      address.
- [ ] Approve building the sandbox image on ARM64 and re-running the tag
      attack suite there before judging (or explicitly accept the
      amd64-only qualification as a documented gap, which is not
      recommended).
- [ ] Confirm which synthetic account passwords go into `PA3.md` and which
      stay in the owner's password manager.
- [ ] Confirm that no real model key is placed on the host or in the
      worker environment, and that paid model evaluation remains a
      separate authorization.
- [ ] Confirm the offline checker (`MODEL_OFF=1`) is acceptable for the live
      walkthrough. Supported hard rules require the qualified analyzer image
      on the worker's Docker host; semantic checks remain `unsure`. Any paid
      model run still needs separate authorization. Approve that no provider
      key is placed on the host for the $0 deployment.
- [ ] Approve the recording/evidence plan for `PA3.md`; evidence is
      written only after the real URL, run and walkthrough exist.
