# PA#3 live screens

The home page at `/` is the searchable lab catalog. Sign-in is at `/live`, and existing class, lab, review and submission routes remain under `/live`. The result-release workflow preview is at `/publication`; its example data is separate from live lab progress. Browser calls use `fetch` with `credentials: "include"` against same-origin `/v2`. Next.js proxies those paths to `PA3_API_ORIGIN` (default `http://127.0.0.1:8080`). Mutations send `X-CSRF-Token` from the login response and an `Idempotency-Key`. Protected responses stay in memory and are removed on logout. A failed connection shows the connection error and does not invent a judged submission or a created lab.

## Routes

| Screen            | Route                              | API                                                                                                                                           |
| ----------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in           | `/live`                            | `POST /v2/auth/login`, `GET /v2/auth/me`                                                                                                      |
| Log out           | navigation on every live screen    | `POST /v2/auth/logout`                                                                                                                        |
| Classes           | `/live/classes`                    | `GET /v2/auth/me`, `GET /v2/classes`                                                                                                          |
| Class labs        | `/live/classes/{classId}`          | `GET /v2/auth/me`, `GET /v2/classes/{classId}/labs`                                                                                           |
| Create lab        | `/live/classes/{classId}/labs/new` | `POST /v2/classes/{classId}/labs`                                                                                                             |
| Lab               | `/live/labs/{labId}`               | `GET /v2/labs/{labId}`, `GET /v2/auth/me`, `POST /v2/labs/{labId}/submissions`                                                                |
| Submission status | `/live/submissions/{submissionId}` | `GET /v2/submissions/{submissionId}`                                                                                                          |
| TA review         | `/live/labs/{labId}/reviews`       | `GET /v2/labs/{labId}/reviews`, `GET /v2/labs/{labId}`, `POST /v2/labs/{labId}/reviews/{findingId}/decision`, `POST /v2/labs/{labId}/publish` |
| Published result  | `/live/labs/{labId}/result`        | `GET /v2/labs/{labId}/grades/me`                                                                                                              |
| Concealed 404     | `/live/not-found`                  | none                                                                                                                                          |

A `404` from a lab, class, submission, or review request replaces the screen with Not found. That page does not render class, source, or review data.

## Administrator observer

The administrator account is a read-only observer over the same class, lab, submission and review data. `/v2/classes` returns every class; class-lab and lab reads skip the membership requirement for administrators; the review queue, submission status and invitation list allow an admin read. The admin still cannot submit, create a lab, invite or revoke a student, decide a finding, publish, or see another account’s published grade. Those handlers keep their TA/student checks, and `/live/labs/{labId}/result` shows the administrator an owner-only notice instead of a grade.

## Lab authoring imports

Create lab does not ask the TA to add constraints or tests one row at a time. The TA imports two JSON files and the form sends their `constraints` and `tests` arrays with the create-lab request.

### Constraint file

The documented file is a JSON object with a top-level `constraints` array. A bare array is also accepted, and extra top-level fields are ignored.

```json
{
  "constraints": [
    { "id": "C1", "text": "Do not call `std::sort`.", "deduction": 3 },
    { "id": "C2", "text": "Implement merge sort.", "deduction": 4 }
  ]
}
```

Each constraint contains exactly `id`, `text` and `deduction`. IDs start with a letter, use only letters, numbers, `_` or `-`, and are limited to 32 characters; text is 1–4096 characters; the deduction is 0–10 with at most two decimal places. A lab accepts 1–20 constraints, matching the API contract. The form offers `/constraint-file-example.json` as a download and previews every imported rule with its deduction and text.

### Test file

The documented test file is a JSON object with a top-level `tests` array. A bare array is also accepted as a shortcut, and extra top-level fields are ignored so a full lab export such as `scripts/e2e/data.json` can be imported directly.

```json
{
  "tests": [
    {
      "id": "sample-1",
      "input": "4\n9 1 4 2\n",
      "expectedOutput": "1 2 4 9\n",
      "sample": true
    },
    {
      "id": "hidden-1",
      "input": "5\n3 -1 3 0 -1\n",
      "expectedOutput": "-1 -1 0 3 3\n",
      "sample": false
    }
  ]
}
```

Each test contains exactly `id`, `input`, `expectedOutput` and `sample`. `sample: true` makes the test visible to students; `false` keeps it hidden. IDs are trimmed, must be unique, and are limited to 64 characters. The combined input and output payload is limited to 10 MiB and the file to 500 tests, matching the API contract. Test inputs and expected outputs may be empty strings.

### Import behavior

Each form keeps its previously imported file when a later file fails validation, shows the parser error, and offers a downloadable example. Both dropzones accept drag-and-drop or a file picker, a collapsible format example shows the exact shape, and the preview lists every imported entry before submission. Parsing happens entirely in the browser; no file path or file contents are sent to a separate service. The API still validates and stores the submitted constraints and tests and remains authoritative.

## Authoring walkthrough

1. Start the Go API on port 8080 and the web app (`npm run dev:web` from the repository root). Set `PA3_API_ORIGIN` if the API is not on `http://127.0.0.1:8080`. The API web origin must be the Next origin so cookie and CSRF checks accept the browser.
2. Open `http://127.0.0.1:3000/live` and sign in as the assigned TA. A wrong password stays on the form and shows the problem `detail`.
3. Open the class, then Create lab. Enter the statement, the opening time, the deadline, CPU seconds, and memory. Import the constraint and test JSON files described below; the form previews the imported rules and test IDs before submission. Submit.
4. If the API rejects the body, the form stays and shows the problem `detail`. No lab id is shown for that attempt.
5. Log out. The class and lab data leave the screen. Sign in as an enrolled student, open the lab, and confirm the model-review notice and sample tests. Hidden test contents are not on the page.
6. Submit source. The status page polls `GET /v2/submissions/{submissionId}` and shows judge state and test timing only.
7. Log out, sign in as the assigned TA, and open Review. Each finding shows the checker verdict, evidence lines, submitted source, and a deduction choice of pass, violation, or unsure. Unsure starts unselected and does not send a confirming decision. The publication gate lists the current blockers and keeps its button disabled until the queue reports no pending reviews, processing is complete and the loaded deadline has passed.
8. When the gate is ready, choose Publish lab, review the irreversible-publication confirmation, and confirm with the keyboard or pointer. The button shows a busy state; a refusal is shown as the API's problem detail and nothing is published.
9. Open another class's lab or queue. The API's concealed 404 becomes the not-found page.

## Publication and the owner-only result view

The review queue computes a readiness gate from the review response: `processingPending`, `reviewPending` and the lab deadline. The Publish button stays disabled while any blocker remains. When the gate is ready, Publish lab opens a confirmation panel. The confirm button receives focus, Shift+Tab reaches Cancel, Escape cancels and focus is not trapped. At narrow widths the panel stacks and the actions become full-width 44px controls. On success the panel reports the publication time; on failure it shows the RFC 9457 problem `detail` and refreshes the queue. The client never publishes automatically after the last review.

The client gate is guidance, not authorization. Removing `disabled` or calling `POST /v2/labs/{labId}/publish` directly cannot publish: the API still verifies the session, CSRF token, Origin, current TA role, class ownership, server deadline, complete processing, every required review and the idempotency key. A refusal is displayed, and no grade or deduction is rendered. The server remains authoritative.

`/live/labs/{labId}/result` is the only student-facing result screen. It reads `GET /v2/labs/{labId}/grades/me`, which scopes the response to the signed-in student. Before publication the API returns the concealed `grade-not-found` problem, and the screen says only that no published grade exists; it shows no deductions, findings or provisional mark. After publication it shows the owner's grade, formula grade and confirmed deductions only. Checker findings, evidence, unsure history, review history and sample membership are not part of the projection and are rejected if a response carries those fields. Other students, other classes and TAs do not receive the owner projection.

Protected query data is held in memory with `gcTime: 0`. Sign-in and sign-out clear the TanStack Query cache in addition to the CSRF token, so a later student session cannot read an earlier TA review response or another student's result.

Focused component and API tests cover the gate, confirmation, refusal, before/after result shapes, private-field rejection and cache clearing. Playwright is not installed in this repository, so no browser runner is available; browser-only keyboard and narrow-screen checks remain a manual walkthrough until a browser test dependency is approved and installed.
