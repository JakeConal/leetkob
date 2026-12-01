# PA#4 marking hand-in (owner only)

This page names configuration variables and the hand-in procedure. It contains
no secret values and no live paths. No live marking file exists in this
repository: `marking.env` is created by the owner, outside the checkout, at
hand-in time. The agent does not read, create, rotate, attach, submit or
transmit that file or any value in it, and this page does not claim that a
hand-in happened.

## 1. Dedicated marking configuration

Use one private file, `marking.env`, kept beside the submission ZIP, never
inside the checkout. Keep it separate from `deploy/.env` and from the two
`.env.example` templates. Create it with owner-only permissions (for example
`umask 077`) and source it only in a trusted terminal.

`.gitignore` covers `.env`, `.env.*`, `deploy/.env` and `*.log`, but it
does not ignore a file named `marking.env`. The Docker ignore files exclude
`**/.env` and `**/.env.*`, which also do not match `marking.env`. That is why
the file must live outside the repository and every build context; do not rely
on ignore rules to hide it.

### Run mode and isolation guards

| Variable                           | Meaning / unit                                                                                                                               |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `MODEL_OFF`                        | Offline/live selector for the checker, worker and broker client. Offline is selected before any provider configuration or credential access. |
| `CHECKER_ISOLATED_ANALYZER`        | Boolean guard for the separate host CLI. The marking image uses its verified bundled parser.                                                 |
| `WORKER_ISOLATED_ANALYZER`         | Boolean guard; the live production worker refuses to start without it.                                                                       |
| `CHECKER_REQUIRE_PARSER_ISOLATION` | Set by the hardened checker image; do not override. A missing or unsupported parser isolation control exits instead of falling back.         |

### Checker and worker model settings

| Variable                                                              | Meaning / unit                                                                                                                                           |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MODEL_URL`                                                           | HTTPS provider endpoint; no embedded credentials or query parameters.                                                                                    |
| `MODEL_NAME`                                                          | Configured model identifier. The same name is used by the checker and by broker mode.                                                                    |
| `MODEL_TOKEN`                                                         | Checker-only private credential value (not a path); broker mode reads no such value. Never pass a live value as a command argument or put it in the ZIP. |
| `MODEL_TOKEN_FILE`                                                    | Worker-only path to the operator-mounted credential file. The file stays outside the checkout and outside the ZIP.                                       |
| `MODEL_TIMEOUT_SECONDS`                                               | Per-call provider deadline, in seconds.                                                                                                                  |
| `MODEL_MAX_INPUT_TOKENS`, `MODEL_MAX_OUTPUT_TOKENS`                   | Conservative per-call token bounds.                                                                                                                      |
| `MODEL_INPUT_MICRO_USD_PER_TOKEN`, `MODEL_OUTPUT_MICRO_USD_PER_TOKEN` | Integer micro-USD per token; 10,000 micro-USD = one cent. A missing or invalid price refuses configuration or dispatch.                                  |
| `MODEL_MAX_CALLS_PER_LAB`                                             | Worker-only request ceiling per lab, in calls.                                                                                                           |
| `MODEL_MAX_CALLS_PER_DAY`                                             | Worker-only request ceiling per day, in calls.                                                                                                           |
| `MODEL_CALL_LOG`                                                      | Checker-only optional path to a private append-only provenance file; it holds request metadata and a prompt hash, never the key or prompt body.          |
| `MODEL_AUDIT_DIR`                                                     | Worker-only optional path to a private audit directory; it holds the exact sanitized prompts and provenance.                                             |
| `RUN_TIMEOUT_SECONDS`                                                 | Checker analysis deadline in seconds. Defaults to 600, capped at 1740 for direct and model-off marking. Trusted broker CI uses its configured deadline.  |
| `HTTPS_PROXY`, `NO_PROXY`                                             | Marker-provided standard proxy settings. In image marking mode the configured HTTPS model endpoint must be routed through the proxy.                     |

### Trusted broker

| Variable                                                                                    | Meaning / unit                                                               |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `BROKER_PROVIDER_URL`                                                                       | HTTPS provider endpoint used only by the broker.                             |
| `BROKER_MODEL`                                                                              | Broker-selected model identifier.                                            |
| `BROKER_ALLOWED_HOSTS`                                                                      | Comma-separated provider host allowlist.                                     |
| `BROKER_ALLOWED_MODELS`                                                                     | Comma-separated model allowlist.                                             |
| `BROKER_TOKEN_FILE`                                                                         | Path to the provider credential file readable only by the broker.            |
| `BROKER_CAPABILITY_KEY_FILE`                                                                | Path to the capability signing key file (at least 32 bytes).                 |
| `BROKER_LISTEN`                                                                             | Broker listen address; loopback by default.                                  |
| `BROKER_TIMEOUT_SECONDS`                                                                    | Provider call timeout, in seconds.                                           |
| `BROKER_INPUT_MICRO_USD_PER_TOKEN`, `BROKER_OUTPUT_MICRO_USD_PER_TOKEN`                     | Integer micro-USD per token.                                                 |
| `BROKER_LAB_CAP_MICRO_USD`                                                                  | Lab spending ceiling, in micro-USD; it cannot exceed the repository lab cap. |
| `BROKER_RUN_CAP_MICRO_USD`                                                                  | Per-run spending ceiling, in micro-USD.                                      |
| `BROKER_MAX_CALLS_PER_LAB`, `BROKER_MAX_CALLS_PER_RUN`                                      | Request ceilings, in calls.                                                  |
| `BROKER_CAPABILITY_TTL_SECONDS`                                                             | Signed run-capability lifetime, in seconds.                                  |
| `BROKER_MAX_REQUEST_BYTES`                                                                  | Whole request body ceiling, in bytes.                                        |
| `BROKER_MAX_STATEMENT_BYTES`, `BROKER_MAX_SOURCE_BYTES`, `BROKER_MAX_CONSTRAINT_TEXT_BYTES` | Per-field payload ceilings, in bytes.                                        |
| `BROKER_MAX_CONSTRAINTS`                                                                    | Constraints accepted per request.                                            |
| `BROKER_MAX_INPUT_TOKENS`, `BROKER_MAX_OUTPUT_TOKENS`                                       | Token bounds applied by the broker.                                          |
| `BROKER_PROVENANCE_LIMIT`                                                                   | Retained provenance record ceiling.                                          |

The broker writes structured provenance to stdout and has no separate audit
path variable. Keep the parent directory of `MODEL_CALL_LOG` owner-only; the
worker creates `MODEL_AUDIT_DIR` with operator-private permissions.

### Candidate-to-broker client

| Variable                       | Meaning / unit                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `MODEL_BROKER_URL`             | Broker semantic endpoint; HTTPS with no credentials, query or fragment.                    |
| `MODEL_BROKER_CAPABILITY`      | Signed run-scoped capability; not a provider key, but still private and scoped to one run. |
| `MODEL_BROKER_ALLOW_PLAINTEXT` | Opt-in that permits a plaintext broker URL only on the isolated broker Docker network.     |

The root `.env.example` still lists `MODEL_PROVIDER`, `MODEL_API_KEY` and
`MODEL_SPENDING_CAP_USD`. The PA#4 checker, worker and broker take no marking
configuration from those three names; do not use them as marking switches and
never put a live value in them.

## 2. Synthetic-only local checks

Run these before hand-in from the Linux/WSL shell used for marking. They use
only synthetic values and make no provider request. `MODEL_OFF` must select
offline before the fake endpoint and fake token are visible. On Windows, the
worker audit-permission assertion does not hold because NTFS does not report
POSIX modes; run that step in WSL.

```bash
cd apps/backend
MODEL_OFF=1 \
MODEL_URL=https://fixture.invalid/v1/chat/completions \
MODEL_NAME=synthetic-model \
MODEL_TOKEN=SYNTHETIC-NOT-A-LIVE-TOKEN \
MODEL_INPUT_MICRO_USD_PER_TOKEN=0 \
MODEL_OUTPUT_MICRO_USD_PER_TOKEN=0 \
go run ./cmd/checker --data /absolute/path/to/staged-inputs \
  --predictions /absolute/path/to/out.jsonl
```

Expected: the command logs that offline mode was selected before provider
configuration, reads no credential, and writes predictions with semantic pairs
`unsure`.

```bash
cd apps/backend
go test ./internal/checker ./internal/broker ./cmd/worker ./cmd/model-broker -count=1
cd ../..
npm run security:secrets
```

The secret scan reads the working tree and Git history for high-confidence key
patterns and makes no network call.

Never put a live value in any of these places:

- chat, an issue, a pull request or a commit message;
- a command argument or shell history;
- a committed file or a Docker build argument;
- the submission ZIP, its file list or its metadata;
- a log, screenshot or screen recording.

## 3. Hand-in sequence (owner only)

1. Complete the verification checklist in section 5 on a clean checkout.
2. Build the ZIP from the committed tree, for example with
   `git archive --format=zip -o pa4-handin.zip HEAD`.
3. Create `marking.env` beside the ZIP, not inside it, with owner-only
   permissions. Fill only the variables needed for the chosen mode, entering
   values in that private file rather than on a command line. Prefer broker or
   worker token-file variables that point at credentials already installed on
   the trusted host, so the file carries paths rather than a key.
4. Sign in to the course portal with the owner's student account.
5. Attach the ZIP and `marking.env` as two separate attachments. Never merge
   them, and never paste the file contents into the submission text. If the
   portal accepts only one attachment, stop and ask the instructor for a private
   channel rather than embedding the credential.
6. Check the portal's attachment list and confirmation page before believing
   the hand-in succeeded.
7. Revoke immediately after marks, as described in section 4.

## 4. Post-mark revocation

- Revoke the provider credential in the provider console, then issue a
  replacement only if a later run is authorized.
- Rotate the capability signing key behind `BROKER_CAPABILITY_KEY_FILE` and
  restart the broker; old capabilities then fail verification.
- Remove or replace the files referenced by `MODEL_TOKEN_FILE` and
  `BROKER_TOKEN_FILE`.
- Delete `marking.env`, `MODEL_CALL_LOG` and the contents of
  `MODEL_AUDIT_DIR` according to the retention rule for the course.
- Confirm the revoked credential is rejected. Do not make an unapproved paid
  request to prove it; the provider console's revoked state is enough.
- Record only the date, the variable names touched and the provider's
  revocation confirmation. Never record the value.
- Remove the separate marking attachment if the portal allows it.

## 5. Agent boundary

The agent must not read, create, rotate, attach, submit or transmit the live
`marking.env` or any live credential value. No live marking file exists in the
repository. The agent may check variable names and file placement without
opening a credential file.

## 6. Verification checklist

Run the Git checks from the repository root in the Linux/WSL shell. Set
`HANDIN_DIR` to the owner-chosen directory that will hold the ZIP and
`marking.env`; the archive and permission checks use it. The commands use
variable names only and print no secret values. Expected results are stated
for each step.

- [ ] Nothing protected is tracked by Git. Expected:
      `ok: no protected path tracked`.

      ```bash
      git ls-files | grep -E '(^|/)\.env|marking\.env|model-token|\.log$|\.pem$|\.key$' \
        | grep -v '\.env\.example$' || echo "ok: no protected path tracked"
      ```

- [ ] The working tree contains no `marking.env`. Expected:
      `ok: no marking file in the tree`. If the file is listed, move it beside
      the ZIP.

      ```bash
      git status --porcelain --untracked-files=all \
        | grep -E 'marking\.env|(^|/)\.env$' \
        || echo "ok: no marking file in the tree"
      ```

- [ ] The archive excludes `.env`, `marking.env`, token files and logs.
      Expected: `ok: archive clean`.

      ```bash
      HANDIN_DIR=/absolute/path/to/handin
      git archive --format=zip -o "$HANDIN_DIR/pa4-handin.zip" HEAD
      unzip -Z1 "$HANDIN_DIR/pa4-handin.zip" \
        | grep -E '(^|/)\.env|marking\.env|model-token|\.log$|\.pem$|\.key$' \
        | grep -v '\.env\.example$' || echo "ok: archive clean"
      ```

- [ ] No entry in the archive equals the path stored in a sensitive path
      variable. Expected: no `STOP` line. The command reads values from
      `marking.env` but prints only the variable name.

      ```bash
      HANDIN_DIR=/absolute/path/to/handin
      . "$HANDIN_DIR/marking.env"
      for v in MODEL_CALL_LOG MODEL_AUDIT_DIR MODEL_TOKEN_FILE \
               BROKER_TOKEN_FILE BROKER_CAPABILITY_KEY_FILE; do
        p=${!v:-}; [ -n "$p" ] || continue
        b=$(basename "$p")
        if unzip -Z1 "$HANDIN_DIR/pa4-handin.zip" \
             | awk -v b="$b" '{n=split($0,a,"/"); for(i=1;i<=n;i++) if(a[i]==b){print; next}}' \
             | grep -q .; then
          echo "STOP: $v path is in the archive"
        fi
      done
      ```

- [ ] The Docker build contexts exclude `.env` files. The committed
      `.dockerignore` files contain `**/.env` and `**/.env.*`; confirm no
      secret-bearing `ARG` or `ENV` was added to a Dockerfile and that
      `marking.env` is not inside any build context. Expected: no
      secret-bearing build argument.

- [ ] `marking.env` sits beside the ZIP and has owner-only permissions.
      Expected: `stat` shows no group or other access.

      ```bash
      HANDIN_DIR=/absolute/path/to/handin
      stat -c '%a %n' "$HANDIN_DIR/pa4-handin.zip" "$HANDIN_DIR/marking.env"
      ```

- [ ] The ZIP is the artifact you intend to submit. Expected: its file list
      matches the committed tree and contains no file from the exclusion list
      above.

Do not commit `marking.env`, the ZIP, `MODEL_CALL_LOG` or the
`MODEL_AUDIT_DIR` contents.
