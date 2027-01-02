# PA#3 public retention spot check

Task 8.3 requires the public synthetic-account service to remain reachable
until PA#4 marks are released. This directory records a real, read-only
availability and privacy check made after the PA#4 submission deadline. It is
a spot check, not continuous uptime monitoring and not proof that PA#4 marks
have been released.

## 2026-12-04 check

| Field              | Observed value                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| Checked at         | `2026-12-04T03:38:53.556Z`                                                                        |
| Public URL         | <https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/live>                              |
| DNS / TLS          | `4.194.26.32`; valid Let's Encrypt certificate, TLS 1.3, `TLS_AES_128_GCM_SHA256`                 |
| HTTPS response     | `200`, `text/html`, title `LeeTKOB live`, Caddy `Via` header, HSTS enabled                        |
| TA A sign-in       | `200`; `PA3 TA A`, role `ta`, class `PA3 Class A`; Secure/HttpOnly/SameSite=Lax session cookie    |
| TA A data          | 11 labs in PA3 Class A, including the official sort-merge lab; 4 findings, 3 still require review |
| TA B sign-in       | `200`; `PA3 TA B`, role `ta`, class `PA3 Class B`                                                 |
| Cross-class denial | `404 application/problem+json` for TA B reading TA A's official lab                               |
| Side effects       | Two synthetic sign-in sessions; no model calls, submissions, decisions or publications            |
| Secrets recorded   | None; session cookies and CSRF tokens were not copied into the artifact                           |

The machine-readable observation is
[`2026-12-04.json`](2026-12-04.json). It records the exact response metadata,
TLS certificate details, account/class projections and the concealed
cross-class problem body. It does not include session values.

## What this does and does not establish

This check establishes that the deployed application, database-backed PA3
data, authentication, class scoping and assigned-TA review queue were reachable
and functioning at the recorded time. It does not establish continuous
availability between checks, future uptime, a matching application revision,
or completion of task 8.3. Task 8.3 stays open until PA#4 marks are actually
released and the service is confirmed reachable at that point.

The earlier deployment, walkthrough, worker-restart and privacy evidence
remains in [`../README.md`](../README.md),
[`../live-model/README.md`](../live-model/README.md) and
[`../../pa3-azure/README.md`](../../pa3-azure/README.md).

## Reproducing the check

Use only the intentionally public synthetic accounts from
[`../../../../PA3.md`](../../../../PA3.md). The check is read-only except for
normal sign-in sessions. Run it from a machine that can reach the public
origin:

```bash
origin=https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com
curl -fsS -D - "$origin/live" -o /dev/null
curl -fsS -c /tmp/pa3-ta-a.cookies \
  -H 'content-type: application/json' \
  -H "origin: $origin" \
  --data '{"email":"ta-a@assessment.leetkob.test","password":"<from PA3.md>"}' \
  "$origin/v2/auth/login"
curl -fsS -b /tmp/pa3-ta-a.cookies "$origin/v2/auth/me"
curl -fsS -b /tmp/pa3-ta-a.cookies \
  "$origin/v2/labs/ec398a45-3b0a-495c-9df1-68b0e79236a8/reviews"
```

Sign in as `ta-b@assessment.leetkob.test` and request the same lab to verify
the concealed `404`; never copy a session cookie or CSRF token into evidence.
