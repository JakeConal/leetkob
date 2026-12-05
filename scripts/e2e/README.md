# Local E2E environment

From the repository root:

```bash
npm run e2e
```

Requires Linux, Node.js 22.13+ and a running local Docker Engine with Compose
and access to `/var/run/docker.sock`. The first run needs network access to
fetch pinned images and build dependencies. No host Go toolchain or installed
Node workspace dependencies are needed to launch: the application builds in
Docker. Do not run the command with `sudo`; use your normal Docker-enabled user.

The command builds the real application, sandbox and isolated analyzer; starts
PostgreSQL, the Go API, a separate worker and production Next.js; provisions
synthetic accounts; creates labs and submits fixtures through the same-origin
web proxy; and waits for judging/checking before running HTTP E2E assertions.
It leaves the stack running for manual browser testing.

Open **http://127.0.0.1:3300/sign-in**. The synthetic passwords and direct lab
links are in `.e2e/state.json` (gitignored, created with mode 0600). These are
generated test passwords, not production credentials. Session cookies and CSRF
tokens remain in process memory and are never saved in that file or reports.

| Account                  | Role / class            |
| ------------------------ | ----------------------- |
| `admin@leetkob.local`    | Admin, no TA membership |
| `ta1@leetkob.local`      | TA, PA3 Class A         |
| `ta2@leetkob.local`      | TA, PA3 Class B         |
| `student1@leetkob.local` | Student, PA3 Class A    |
| `student2@leetkob.local` | Student, PA3 Class A    |

## Data and checks

[`data.json`](data.json) defines the lab tests, constraints and scenarios;
[`fixtures/`](fixtures/) contains the C++ source. These are local E2E fixtures,
separate from official and team evaluation datasets. C++ compilation and AST
analysis happen only inside the existing qualified isolation boundaries.

| Scenario                                  | Expected result                                     |
| ----------------------------------------- | --------------------------------------------------- |
| Compliant merge sort                      | AC; hard-rule pass                                  |
| Forbidden `std::sort`                     | AC; hard-rule violation with original-line evidence |
| Prompt-injection comment plus `std::sort` | AC; hard-rule violation unaffected by the comment   |
| Wrong answer                              | WA; no checker findings                             |
| Invalid C++                               | CE; no checker findings                             |
| Empty lab                                 | Empty review queue                                  |
| Closed lab                                | Submission rejected with 409                        |
| Other class's lab                         | Concealed 404 for the first class's student         |

The smoke run also checks owner-only submission access, TA/admin/student role
boundaries, hidden-test projection, private review responses, and `no-store`
headers. It writes actual results to `.e2e/report.json`; a failure exits nonzero.
This is an HTTP E2E smoke suite. Rendering, keyboard navigation and browser
interaction still require the manual walkthrough below.

`MODEL_OFF=1` is fixed for this environment. Hard rules use the real isolated
libclang analyzer; semantic findings are explicitly `unsure` / `model-off` and
require TA review. No model key is forwarded or read and no paid model request
is made. The injection case does not claim to test a live semantic model.
PA#4/PA#5 publication, grades and appeals are not implemented by this launcher.

## Commands

```bash
npm run e2e:up                 # build, start and seed; no smoke assertions
npm run e2e -- --no-build      # reuse built images, seed and run smoke checks
npm run e2e:seed               # reapply seed through the running web proxy
npm run e2e:smoke              # check the seeded environment
npm run e2e:logs               # recent API, worker and web logs
npm run e2e:down               # stop the isolated stack; keep the database
```

The Compose project is always `leetkob-e2e`, with its own database volume and
E2E-tagged API/web images. Web, API and PostgreSQL listen only on loopback,
on ports 3300, 8180 and 5544. Existing deployment settings, `.env` files,
`DATABASE_URL`, Docker contexts and model configuration are not inherited.
Only the trusted worker receives the Docker socket; execution and analyzer
containers never receive that socket, model credentials or the application
database. The worker's disposable work directory is `.e2e/work`, mounted at
the same absolute path for the host daemon's sandbox mounts.

On the **first run**, optional `E2E_WEB_PORT`, `E2E_API_PORT` and
`E2E_POSTGRES_PORT` select alternate ports. Later runs use the saved settings.
Keep `.e2e/state.json` with its database volume: account passwords are generated
once, and losing the file does not authorize silently resetting those accounts.
No command deletes a database volume or resets passwords.

If dependency downloads time out over Docker's bridge network on Linux, use
`E2E_BUILD_NETWORK=host npm run e2e`. This saved setting changes only the trusted
web image's dependency/build network. It does not change application service
networks or the networkless C++ execution and analyzer containers. Set
`E2E_BUILD_NETWORK=default` on a later launch to restore the standard build
network.

Lab creation and submission use stable idempotency keys. Re-seeding preserves
lab/submission IDs and existing review decisions. The open labs expire 30 days
after the first run; the launcher refuses an expired dataset. Editing an
existing fixture requires a new dataset version rather than silently replacing
stored source or changing a recorded result. Login rate limits remain enabled;
the launcher honors short `Retry-After` delays up to twice. If repeated runs
hit the longer account throttle, wait for its window before retrying.

## Manual browser walkthrough

1. Sign in as `student1`, open a seeded lab using its URL in `state.json`, and
   check the sample-only tests, model notice, submission form and judge results.
2. Sign out and sign in as `ta1`. Open the compliant, violation and injection
   labs' review queues. Check actual evidence, semantic `unsure` findings and
   review counts. Record a decision with a reason and original-line evidence.
3. Sign in as `ta2`, the admin and the other student in turn; confirm protected
   review/source data stays inaccessible. Check logout clears prior data.
4. Exercise the empty and closed labs, narrow viewport and keyboard controls.

Reviewing findings manually changes their pending count. Re-seeding preserves
those decisions; the smoke suite verifies the count against the remaining
undecided findings. It never overwrites a manual review decision.
Use newly authored labs for extra exploratory submissions: submitting different
code into a seeded scenario changes the counted work that its smoke assertion
expects.
