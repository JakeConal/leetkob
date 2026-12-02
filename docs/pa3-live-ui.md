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

## Test-file import

Create lab does not ask the TA to add tests one row at a time. The TA imports one JSON file and the form sends that file's `tests` array with the create-lab request.

The documented file is a JSON object with a top-level `tests` array. A bare array is also accepted as a shortcut, and extra top-level fields are ignored so a full lab export such as `scripts/e2e/data.json` can be imported directly.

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

The form keeps the previously imported tests when a later file fails validation, shows the parser error, and offers `/test-file-example.json` as a download. The dropzone accepts drag-and-drop or a file picker, a collapsible format example shows the exact shape, and the preview lists every imported ID with sample/hidden state and byte sizes. Parsing happens entirely in the browser; no file path or file contents are sent to a separate service. The API still validates and stores the submitted tests and remains authoritative.

## Authoring walkthrough

1. Start the Go API on port 8080 and the web app (`npm run dev:web` from the repository root). Set `PA3_API_ORIGIN` if the API is not on `http://127.0.0.1:8080`. The API web origin must be the Next origin so cookie and CSRF checks accept the browser.
2. Open `http://127.0.0.1:3000/live` and sign in as the assigned TA. A wrong password stays on the form and shows the problem `detail`.
3. Open the class, then Create lab. Enter the statement, two constraints with deductions, the opening time, the deadline, CPU seconds, and memory. Import the JSON test file described below; the form previews the imported test IDs and counts before submission. Submit.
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
