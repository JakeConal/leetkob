# LeeTKOB Agent Rules

## Stack and local entry points

- PA#6 uses Go 1.27.5 in `apps/backend` (API, worker and checker), PostgreSQL and the Next.js App Router in `apps/web` (React, TanStack Query, `/live`). Use Node.js 22.13+, ESM, strict TypeScript and npm workspaces.
- For the local demo, follow [Compose setup](README.md#run-locally-with-docker-compose). Open `http://127.0.0.1:3000/`. The web container reaches `api:8080` internally. Compose publishes only the web port by default.
- For host development, `npm run dev:local` defaults to web 3000, Go API 8080 and PostgreSQL 5545. See [run-local.sh](scripts/run-local.sh) for overrides. For integration tests use a disposable local database via `POSTGRES_URL`. Never point tests at the deployment.
- `npm run dev` starts the PA#2 compatibility app (web 3000, NestJS/Fastify 3001 in `apps/api`). Keep its in-memory publication contract aligned with Go `internal/compatpub`. Keep domain logic independent of storage, authentication, frameworks and HTTP.

## Commands

- Install: `npm ci --ignore-scripts` (the same command CI runs)
- Lint: `npm run lint`
- Format check: `npm run format:check`
- Type check: `npm run typecheck`
- Tests: `npm test` (official inputs, Node suites and Go with the race detector)
- Production builds: `npm run build` for Node workspaces. `npm run typecheck` also builds the Go module.
- Security: `npm run security`

## Conventions

- Keep domain rules pure and inject repositories, clocks, and authentication boundaries.
- Return errors as RFC 9457 `application/problem+json` with documented absolute type URIs.
- Add or update contract tests before changing externally visible API behavior.
- Prefer React Server Components; keep TanStack Query and other browser state in small client boundaries.
- Follow `docs/design/theme.md` for UI tokens, grid, typography, accessibility, and responsive behavior.
- Use pull requests after `main` protection is enabled; never bypass a required check.

## Never

- Never expose a secret to submitted code or a sandbox, including through environment variables.
- Never make a real model call in unit or contract tests. See `AI-LOG.md` decision D1.
- Never edit a test, eval case, expected label, or contract merely to make a check pass.
- Never trust caller-supplied role headers; verify signed identity claims. See `AI-LOG.md` decision D2.
- Never publish a lab before its submission deadline. See `AI-LOG.md` decision D11.
- Never publish a lab while any review remains pending.
- Never fabricate evaluation or deployment evidence: a provider request ID, token/cost record, dev-run output, CI run, or deployment URL that did not actually happen. See `AI-LOG.md` decision D13 and issue #38.
- Never compile or parse untrusted source outside the qualified isolation boundary, and never place a live model key where student code can reach it through the environment, files, or `#include`. See `AI-LOG.md` decision D1 and the PA#3 design decisions 6-7.
- Never weaken or skip a sandbox control, attack submission, required check, or branch protection to make a check pass.

## Review and evidence

- Inspect the diff for test files, `docs/contract/`, `evaluation/official/`, `evaluation/official-source.json`, `scripts/evaluation/` and `.github/workflows/`. Run `node scripts/evaluation/sources.mjs verify evaluation/official`. Review any change to the verifier or manifest separately.
- Before attributing CI results to a commit, compare the full SHA in the job's checkout log with the intended revision. A PR's `head_sha` can differ from the temporary merge that ran. If they differ, record both and find a matching run or test that exact revision before claiming coverage. See [the PA#5 example](docs/evidence/pa6-workflow/w2/README.md#w21).
- For a running demo, match the app's [GET /version](apps/web/app/version/route.ts) commit to that checkout. A null version leaves the build unverified. Record failed and skipped checks separately.

## Permissions

### Allowed

- Read repository files and run documented checks.
- Edit implementation, tests, contracts, and documentation within the requested change.
- Create local commits and push feature branches for the requested work.

### Ask first

- Add another runtime dependency or change the documented API contract.
- Change repository visibility, branch protection, CI permissions, or deployment settings outside PA#2.
- Trigger a paid model request, external deployment, or destructive migration.

### Never

- Read, print, commit, transmit, or rotate a live credential.
- Weaken or delete a required test, eval case, label, or branch check to obtain green CI.
- Submit coursework, post messages, or act as a team member without the user's explicit instruction.
