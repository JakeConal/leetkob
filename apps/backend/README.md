# LeeTKOB Go backend (PA#3)

The PA#3 production commands for LeeTKOB. Three separate processes own
three separate responsibilities, per the assignment: the API never judges
inline, the worker drains the durable queue, and the checker marks a
dataset independently of the product.

- `cmd/api` serves production `/v2` session, class/lab, submission and private
  TA-review routes plus `/healthz`. The contract is
  [`docs/contract/pa3-openapi.json`](../../docs/contract/pa3-openapi.json).
  The PA#2 compatibility API in `apps/api` retains its separate fixture storage.
- `cmd/worker` leases PostgreSQL jobs, compiles and judges C++ in qualified
  containers, then checks Accepted submissions. Attempt fences and transactions
  prevent duplicate verdicts after restart or competing workers. Hard rules use
  isolated libclang; the bounded semantic adapter is selected explicitly.
- `cmd/checker` discovers arbitrary datasets using
  `--data <dir> --predictions <file>`. Its offline image decides ban-list pairs
  and emits `unsure` for semantic pairs with `MODEL_OFF=1`. Exit 0 means a valid
  prediction run; exit 2 means invalid invocation/data. Run the unmodified
  upstream scorer separately; scorer exit 1 is a valid threshold failure.

## Toolchain and module pins

| Component             | Pin                                             | License      |
| --------------------- | ----------------------------------------------- | ------------ |
| Go                    | 1.27.4 (snap, `go 1.27.4` in `go.mod`)          | BSD-3-Clause |
| `jackc/pgx/v5`        | v5.11.0                                         | MIT          |
| `jackc/pgpassfile`    | v1.0.0 (transitive)                             | MIT          |
| `jackc/pgservicefile` | v0.0.0-20240606120523-5a60cdf6a761 (transitive) | MIT          |
| `jackc/puddle/v2`     | v2.2.2 (transitive)                             | MIT          |
| `golang.org/x/crypto` | v0.59.0 (Argon2id)                              | BSD-3-Clause |
| `golang.org/x/sync`   | v0.25.0 (transitive)                            | BSD-3-Clause |
| `golang.org/x/sys`    | v0.50.0 (transitive)                            | BSD-3-Clause |
| `golang.org/x/text`   | v0.44.0 (transitive)                            | BSD-3-Clause |

Exact `go.sum` entries and the resolved image digests are recorded during
the clean build qualification in CI (task 1.4/8.1). No provider SDK,
telemetry package or JWT library is used: provider transport is the Go
standard library behind an injected port, and sessions are opaque
server-side tokens.

## Verified onboarding

Registration, email verification, class invitations and administrator TA
assignment live under `/v2/auth/register`, `/v2/auth/verifications/*`,
`/v2/classes/{classId}/invitations`, `/v2/invitations/accept` and
`/v2/admin/classes*`. The approved contract is
[`docs/contract/onboarding-api.md`](../../docs/contract/onboarding-api.md).

Environment for the API:

- `ONBOARDING_MAIL_KEY_FILE` — 32-byte AES key (raw or base64), mode 0400. If
  absent, onboarding mutations return `503`; there is no plaintext fallback.
- `TRUSTED_PROXY_CIDRS` — optional comma-separated CIDRs. Only when the direct
  peer is inside one is `X-Forwarded-For` used for rate-limit subjects.

The encrypted outbox is delivered by a separate trusted process. It needs its
own restricted `leetkob_mail` login (apply `db/003_mail_permissions.sql`), the
same key file, and:

- `DATABASE_URL`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, optional `SMTP_USERNAME`,
  `SMTP_PASSWORD_FILE`, `SMTP_SERVER_NAME`
- `SMTP_TLS_MODE=starttls` (default) or `implicit`

```bash
go run ./cmd/mail-dispatcher
```

STARTTLS is mandatory unless implicit TLS is selected; certificate verification
uses the system roots and configured host. Tests and local development use the
synthetic transport only; no test sends external email.

## Startup

```bash
cd apps/backend
go build ./...
PORT=8080 DATABASE_URL=postgres://... go run ./cmd/api
DATABASE_URL=postgres://leetkob_worker:... MODEL_OFF=1 go run ./cmd/worker
MODEL_OFF=1 go run ./cmd/checker --data <dataset-dir> --predictions <output.jsonl>
```

## Sandbox

Untrusted C++17 compilation and execution go through
`internal/sandbox`. The fixed image, the nine attack fixtures, and the
exact `docker build` / `docker create` lines the `pa3` tag job runs are in [`sandbox/README.md`](sandbox/README.md). The judge maps student verdicts separately from infrastructure failure.
The tag job rejects skipped sandbox attacks.

```bash
cd apps/backend
CGO_ENABLED=0 go test ./internal/sandbox/... -count=1 -timeout 20m
```

`PORT` selects the listen port (default 8080, validated 1–65535). With
`DATABASE_URL` set, the API opens a bounded connection pool (max 4
connections), applies the additive schema, and health verifies the store.
Without it, the process runs storeless and health reports process state
only. Give the worker its own `DATABASE_URL` for the dedicated
`leetkob_worker` database login. The API initializes the schema and the
operator applies the [worker grants](../../deploy/README.md#worker-database-login)
before starting the worker. The worker verifies the restricted login at
startup and refuses an owner connection or a login with grade write access.

## Database

PostgreSQL 18 is the one durable store. Local connections bind to
loopback. Set `DATABASE_URL` to a URL the API can open, for example
`postgres://postgres:postgres@127.0.0.1:5432/leetkob?sslmode=disable`.

On startup the API calls `Store.Initialize`, which applies
[`db/001_init.sql`](db/001_init.sql). The script is idempotent: it
creates missing tables and indexes and records `001_init` once in
`schema_migrations`. Running it again does not drop tables, columns, or
rows and does not rewrite existing records. There is no destructive
migration. A change to an existing column would be a new additive script,
not an edit that removes data.

Initialization does not seed accounts, classes, or the marked lab. Those
stay empty until a later product command writes them. The script has no
triggers. Authorization, deadlines, counted selection, lease fencing, and
budget decisions stay in Go and commit or roll back through the
transaction port (`Begin`, `Commit`, `Rollback`). An error before commit,
or a process exit before commit, leaves the interrupted write invisible.
A row that was committed is readable from a new store connection after
restart.

Integration tests read `POSTGRES_URL` when it is set (a superuser URL,
because the test creates and removes a disposable database). Otherwise
they use `postgres://postgres:postgres@127.0.0.1:5432/postgres?sslmode=disable`
when something is already accepting connections on `127.0.0.1:5432`.
When neither is available the integration test skips and says so. A skip
is not a passing durability check. The test database name starts with
`leetkob_it_` and is removed afterward; the test does not empty any
other database.

## Database authority

The checker and worker source paths are covered by a structural Go test
(`internal/checking/no_publication_write_test.go`) that fails if they
reference `PublicationRepo` or any published-mark table. The test proves the
checker/worker code paths have no publication write; it does not provision
PostgreSQL roles. Least-privilege runtime roles and grants remain an
owner-approved deployment change and are not applied by `db/001_init.sql` or
the test suite.

## Health

`GET /healthz` returns `200 {"status":"ok"}` with
`Cache-Control: no-store`. When a store is configured and unreachable, it
returns the contract's `503` `unavailable` problem
(`application/problem+json`, type
`https://leetkob.example/problems/unavailable`) — see
[`docs/contract/fixtures/pa3-problems.json`](../../docs/contract/fixtures/pa3-problems.json).
Non-GET methods receive a `405` problem response.

## Shutdown

All three commands install `SIGINT`/`SIGTERM` handlers. The API drains
in-flight requests for up to 10 seconds before closing; the worker stops
without abandoning durable state (leased jobs become eligible after expiry); the checker exits with its documented code.
A clean API shutdown logs `api shut down cleanly`.
