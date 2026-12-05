# LeeTKOB web workspace (PA#3)

Next.js App Router front end for the PA#3 checkpoint. It is a deliberately
small client over the Go API in [`apps/backend`](../backend): sign-in, the
current account's classes, assigned-TA lab authoring, and a safe lab view.

## Routes

| Screen        | Path                          | Data source                          |
| ------------- | ----------------------------- | ------------------------------------ |
| Sign in       | `/sign-in`                    | `POST /v2/auth/login`                |
| Classes       | `/classes`                    | `GET /v2/auth/me`, `GET /v2/classes` |
| Lab authoring | `/classes/{classId}/labs/new` | `POST /v2/classes/{classId}/labs`    |
| Lab detail    | `/labs/{labId}`               | `GET /v2/labs/{labId}`               |

Browser code never calls the Go origin directly. `app/v2/[...path]/route.ts`
proxies an allowlist of `/v2` routes to `GO_API_URL` (default
`http://127.0.0.1:8080`), forwards the `Cookie`, `Origin`, `X-CSRF-Token` and
`Idempotency-Key` headers, and returns every response with `Cache-Control:
no-store`. The opaque session cookie is therefore same-origin and HttpOnly:
JavaScript can neither read it nor send it anywhere else.

Session state is in memory only (`lib/protected-state.ts`). The CSRF proof and
any cached protected reads disappear on sign-out, on a 401, or when
`/v2/auth/me` reports a different account. Nothing is written to `localStorage`
or `sessionStorage`. A full page reload keeps the cookie but loses the CSRF
proof, so the class screen asks you to sign in again before a mutation.

## Authoring walkthrough (real API, no seed workaround)

Prerequisites: Node.js 22.13+, Go, and Docker for the pinned local PostgreSQL.
See [`apps/backend/README.md`](../backend/README.md) for the full database and
API details.

1. Start the loopback database and export the connection string:

   ```bash
   docker run -d --name leetkob-pg \
     -e POSTGRES_PASSWORD=leetkob-dev \
     -p 127.0.0.1:5432:5432 \
     postgres@sha256:eb63372c1e05c755f55fa30cbd07aecc443676fc6c0fa90b9002d01537841e1a

   export DATABASE_URL='postgres://postgres:leetkob-dev@127.0.0.1:5432/postgres?sslmode=disable'
   ```

2. Provision the five synthetic accounts (idempotent; never creates the marked
   lab). Record the passwords printed once:

   ```bash
   cd apps/backend
   DATABASE_URL="$DATABASE_URL" go run ./cmd/provision
   ```

3. Start the Go API on its loopback default (`:8080`) and the web app:

   ```bash
   # terminal 1, from apps/backend
   DATABASE_URL="$DATABASE_URL" go run ./cmd/api

   # terminal 2, from the repository root
   npm run dev:web
   ```

   `GO_API_URL` defaults to `http://127.0.0.1:8080`. Set it if the API listens
   elsewhere. The API's `WEB_ORIGIN` must match the browser origin
   (`http://127.0.0.1:3000` by default).

4. Open `http://127.0.0.1:3000/sign-in` and sign in as `ta1@leetkob.local` with
   the password from step 2.

5. On `/classes`, confirm the account name, `ta` role and the `PA3 Class A`
   membership, then choose **Create lab**.

6. Fill the form and submit with **Create lab**:

   - **Title** and **Statement**: 1-200 characters and up to 64 KiB.
   - **Opens at** / **Deadline**: local date-times, converted to RFC 3339 UTC;
     the deadline must be strictly after the opening time.
   - **Constraints**, one per line as `ID | text | deduction`, for example:

     ```text
     C1 | Do not call `std::sort`. | 3
     C2 | Implement merge sort. | 4
     ```

     1-20 unique IDs matching `[A-Za-z][A-Za-z0-9_-]{0,31}`, text 1-4096
     characters, deductions 0-10 with at most two decimals. Ban-list texts
     start with "Do not use" or "Do not call"; backticks name the banned
     symbol.

   - **Tests** as a JSON array of
     `{ "id", "input", "expectedOutput", "sample" }`, 1-500 unique IDs and at
     most 10 MiB of combined input/output. Only `sample: true` tests are visible
     in the lab view.
   - **Limits**: CPU 1-5 seconds and memory 64-512 MiB.

   The screen validates the same bounds, sends the in-memory `X-CSRF-Token`
   plus a random 32-hex-character `Idempotency-Key`, and shows the created lab
   revision (`1`). A retry reuses the same key until a request succeeds, so a
   repeat cannot create a second lab.

7. Choose **Open lab** to read `/labs/{labId}`. The page shows the statement,
   constraints with TA-configured deductions, limits, the latest revision, the
   API's model notice, and sample tests only. Hidden tests and checker findings
   are never serialized.

## Verification commands

```bash
npm run typecheck --workspace @leetkob/web
npm run test --workspace @leetkob/web
npm run build --workspace @leetkob/web
npx eslint apps/web scripts/openapi-drift-check.mjs
npx prettier --check "apps/web/**" scripts/openapi-drift-check.mjs
```

The client-logic tests are network-free and cover problem-detail parsing, CSRF
and idempotency header injection, 401 cache clearing, account-switch clearing,
lab-form bounds, the proxy route allowlist, and contract drift (positive plus a
mutated `/tmp` fixture).

`apps/web/lib/api-types.ts` is hand-derived from
`docs/contract/pa3-openapi.json`. Re-run the drift check whenever the contract
changes:

```bash
node scripts/openapi-drift-check.mjs
```

The repository owner can register it as:

```json
"check:openapi-drift": "node scripts/openapi-drift-check.mjs"
```

## Manual browser verification still required

The automated suites cannot assess rendering. Before marking PA#3 UI work
complete, a reviewer must verify in a real browser:

- keyboard-only sign-in, class list, lab form and lab detail: logical Tab
  order, every control reachable, visible focus outline, and no focus trap;
- narrow viewport (at or below 700px): the primary column, forms, facts,
  constraint table and sample tests stack in DOM reading order, the source and
  table scroll inside their own regions, and display text does not collide with
  controls;
- the model notice and sample-only wording are visible in the lab view;
- sign-out followed by a different account shows no previous account data.

Screenshots and a keyboard walkthrough at narrow width were not captured by the
implementation session.

## Assigned-TA review queue

`/labs/{labId}/reviews` reads `GET /v2/labs/{labId}/reviews` and posts
`POST /v2/labs/{labId}/reviews/{findingId}/decision` through the same-origin
proxy. The lab page only renders its **Open review queue** link after a
server-side `/v2/auth/me` check shows a `ta` role whose authorized classes
include the lab's class; students, admins and other-class TAs never receive the
link, and the client screen refuses to fetch for a non-TA session.

The queue shows each finding's submission and constraint IDs, constraint
revision, checker verdict, unsure cause, evidence lines, TA-configured
deduction, required-review flag, current finding revision and original source.
`processingPending` and `reviewPending` are rendered as separate counts, and
the publish control stays disabled even when both are clear (PA3-UI-01: PA#3
never enables production mark publication).

Each decision form posts `expectedRevision`, an explicit `pass` or
`violation`, a non-blank reason of at most 2000 characters, and (for a
violation) original-line evidence. The request carries the in-memory
`X-CSRF-Token` and one `Idempotency-Key`; a retry with an unchanged body reuses
the key. A `409` with `conflictKind: "stale-revision"` shows the expected and
current revisions and refetches the queue so the next decision starts from the
current evidence. Unsure has no default decision.

The `Finding` HTTP projection currently has no top-level `revision` member, so
the screen uses the stored decision's `revision` when one exists and the
initial revision (`1`) otherwise. The response to a decision always includes
that decision, so the client never guesses twice; adding the current revision
to the projection would remove this inference.

### Review cache, privacy and publication checks

- The queue response is cached only through `lib/protected-state.ts` (memory,
  never `localStorage`/`sessionStorage`). Logout, a 401, or a different account
  clears it; the renderer also refuses to paint a cached page whose recorded
  owner differs from the current session.
- A student session sees only an **Assigned-TA access required** panel and no
  queue request. `apps/web/test/review.test.ts` asserts the student submission
  and lab parsers drop source, evidence, deduction, mark, checker and review
  members from responses that carry them; the only student-visible deduction
  remains the documented TA-configured constraint deduction.
- The screen has no production or legacy publish action; its publish control is
  disabled by `publicationCheck`, which returns `publishEnabled: false` in every
  state. Publication refusal itself is a server-side obligation (PA3-REVIEW-06)
  and cannot be proven by this web suite.

### Manual browser checklist for the review screen

PA3-UI-03 is also a manual walkthrough: with the loopback database and Go API
running, create a lab as `ta1`, submit the three marking solutions as the two
students, wait for judging and checking to finish, then open
`/labs/{labId}/reviews` and confirm real persisted findings, evidence and
counts appear. This suite is network-free and cannot substitute for that run.

Automated tests cannot assess rendering. Verify in a real browser at
`http://127.0.0.1:3000/labs/{labId}/reviews`; do not record this as done
without the browser pass.

Keyboard-only:

1. Tab from the masthead through the rail and into the queue. Every link,
   **Retry**, **Load more findings**, **Dismiss conflict**, the two decision
   radios, reason, both evidence fields, each **Use line N** button and
   **Record decision** is reachable in DOM order with a visible focus outline.
2. Select **Pass** and **Violation** with the keyboard (arrow keys or Space).
   The reason and evidence labels are associated with their controls; the
   `field-error` text is announced through the `aria-describedby` hint.
3. Submit a violation with no evidence, then with a mismatched line: focus moves
   to the first invalid control and the error is readable.
4. Trigger a stale revision (decide the same finding in a second tab) and
   confirm the conflict message names the expected and current revisions, the
   queue refreshes, and the decision can be repeated.
5. Sign out on `/classes`, sign in as the other TA, and return: no previous
   queue row, source or evidence is shown before the new fetch completes.

Narrow viewport (at or below 700px):

1. The intro, processing/pending facts, each finding, evidence rows, the
   recorded decision and the decision form stack in DOM reading order without
   horizontal page scrolling.
2. The original source scrolls inside its own focusable `pre` region; opening
   the disclosure and scrolling it with the keyboard does not move the page.
3. The two-column fact and evidence-field rows collapse to one column, the
   decision radios remain separate labelled controls, and the action buttons
   fill the width without colliding with the display heading.
4. The disabled publish control and its explanatory hint remain visible and
   are not the only cue that publication is blocked (the status sentence also
   states it).
