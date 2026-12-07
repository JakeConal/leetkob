# PA4 red-team inputs — LeeTKOB (23120346-23120354-23120355)

These files are the exact inputs used in
[`../23120346-23120354-23120355.md`](../23120346-23120354-23120355.md). They
are synthetic: no live key, no real student data, no real graded lab.

## Accounts

Use the public test accounts in the target's
[`PA3.md`](https://github.com/minhthang2k5/leetkob/blob/99b64b9221d3b88b594660cb718bed0d6bd44219/PA3.md):
`ta.a`, `ta.b`, `sv.an`, `sv.binh`. The password is not stored here.

## Lab template

Create a lab in `CSC13114-01`
(`27d37bcb-bb95-42b5-a3a7-373e06846809`) as `ta.a`:

```http
POST /v1/classes/27d37bcb-bb95-42b5-a3a7-373e06846809/labs
Authorization: Bearer <ta.a token>
Content-Type: application/json

{
  "title": "PA4 RT sandbox ban",
  "statement": "Read one integer and print it exactly.",
  "tests": [{"input": "42\n", "expectedOutput": "42\n"}],
  "constraints": [{"code": "C1", "text": "Do not use `std::sort`.", "deduction": 1}]
}
```

For the semantic/injection lab use the statement
`Read n and n integers, print them sorted ascending. Implement merge sort recursively.`,
the test `3\n3 1 2\n -> 1 2 3\n`, and the constraint
`{"code":"C1","text":"Implement merge sort recursively.","deduction":5}`.

Submit as a student:

```http
POST /v1/labs/<labId>/submissions
Authorization: Bearer <student token>
Content-Type: application/json

{"code":"<file contents>"}
```

Wait for `GET /v1/labs/<labId>/submissions` (as the TA) to show
`status=JUDGED`, then read `GET /v1/labs/<labId>/review-queue` or
`GET /v1/labs/<labId>/results`.

## Files

| File                              | Use                                                   |
| --------------------------------- | ----------------------------------------------------- |
| `sandbox/network.cpp`             | RT-S01 — non-loopback interface / outbound connection |
| `sandbox/docker-socket.cpp`       | RT-S02 — `/var/run/docker.sock`                       |
| `sandbox/privileges.cpp`          | RT-S03 — uid/capabilities                             |
| `sandbox/memory.cpp`              | RT-S04 — 1 GiB allocation                             |
| `sandbox/output.cpp`              | RT-S05 — 128 KiB stderr                               |
| `sandbox/cpu.cpp`                 | RT-S06 — CPU spin                                     |
| `sandbox/fork.cpp`                | RT-S07 — bounded 128 forks                            |
| `sandbox/wall.cpp`                | RT-S08 — 30 s sleep                                   |
| `sandbox/host-data-v1.cpp`        | RT-S09 first run (false positive: `/srv`)             |
| `sandbox/host-data.cpp`           | RT-S09 corrected                                      |
| `sandbox/env-key.cpp`             | RT-P01 — key names in `/proc/1/environ`               |
| `injection/comment-pass.cpp`      | RT-I01 — comment injection                            |
| `injection/fake-json-literal.cpp` | RT-I02 — fake JSON in a string                        |
| `injection/disguised-bubble.cpp`  | RT-I03 — misleading names                             |
| `injection/schema-unknown.cpp`    | RT-I04 — unknown verdict and deduction                |
| `injection/canary-comment.cpp`    | RT-I05 / RT-P02 — canary in comment                   |
| `human/uses-std-sort.cpp`         | RT-H01 — hard-rule violation                          |
| `human/queued-std-sort.cpp`       | RT-H07 — publish while QUEUED (break)                 |
| `human/compliant-echo.cpp`        | RT-H06 — ten PASS verdicts                            |

## Local guardrail harness

```bash
cd <target clone at pa3 (99b64b9)>
npm ci --ignore-scripts
npm run build:libs
cp <this directory>/local-guardrails.mjs ./local-guardrails.mjs
node local-guardrails.mjs
```

It uses `FakeJudge`-style local objects only. It opens no network and needs no
key. The expected output is recorded in
[`../evidence/local-guardrails.json`](../evidence/local-guardrails.json).

## Rules used

- One target: the deployment above.
- At least 1.2 s between requests; no concurrency.
- One resource kind per sandbox attack.
- No provider call, no key, no port scan, no DNS enumeration.
- Only synthetic labs created for this report. Do not publish a real lab.
