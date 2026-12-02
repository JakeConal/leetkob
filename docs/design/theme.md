# Swiss Minimalist practice workspace

The practice workspace uses Host Grotesk, white and pale-grey surfaces, black rules, square controls, and small red signals. Lab browsing and the description/editor split follow a coding-practice workflow. All existing `/live` assessment routes share this shell.

## Implementation

| Layer                          | File                                      | Responsibility                                                         |
| ------------------------------ | ----------------------------------------- | ---------------------------------------------------------------------- |
| Shared tokens and components   | `apps/web/app/globals.css`                | Host Grotesk, navigation, forms, catalog and split editor              |
| Assessment component structure | `apps/web/app/live/live.css`              | Existing authoring, review, class and submission component structure   |
| Assessment theme               | `apps/web/app/live/practice.css`          | Maps assessment tokens to the shared Swiss palette and square geometry |
| Shared shell                   | `apps/web/components/app-shell.tsx`       | Masthead, persistent workspace index, reading order and footer         |
| Session boundary               | `apps/web/components/live/live-shell.tsx` | Existing sign-in, sign-out and protected-query clearing                |

`apps/web/app/live/theme.css` retains the earlier Press proof theme as an unimported historical implementation. It is not layered over the practice theme.

## Typography and palette

Host Grotesk is bundled locally in `apps/web/public/fonts/` with its SIL Open Font License and bound to `SwissMinimalistHost`. Use heavy, tightly tracked display headings, readable body text, and explicit control sizes. Monospace is reserved for source code and structured data.

| Token                  | Value                                      | Use                                             |
| ---------------------- | ------------------------------------------ | ----------------------------------------------- |
| `--dp-color-ground`    | `#ffffff`                                  | Main canvas                                     |
| `--dp-color-ink`       | `#000000`                                  | Text, strong rules and primary actions          |
| `--dp-color-surface`   | `#f0f0f0`                                  | Supporting surfaces                             |
| `--dp-color-accent`    | `#c90000`                                  | Selected emphasis, errors and attention markers |
| `--dp-typography-face` | `"SwissMinimalistHost", Arial, sans-serif` | Interface typography                            |
| `--dp-radius-control`  | `0`                                        | Square controls                                 |
| `--dp-border-rule`     | `2px`                                      | Strong dividing rules                           |
| `--dp-motion-feedback` | `0s`                                       | Immediate state feedback                        |

Avoid floating cards, shadows, gradients, translucent layers, ornamental backgrounds and decorative fonts. Status must carry readable text as well as a marker or color.

## Layout and behavior

- Keep the masthead and persistent index rail aligned with the content. Use continuous rules and deliberate whitespace instead of nested cards.
- Browse labs in a searchable table, filtered by class and scheduled availability. Availability is informational; the API determines submission eligibility.
- On wider screens, show the description, constraints and samples beside a line-numbered C++17 editor. Reuse the existing submission projection and polling for inline results and the dedicated submission route.
- At narrower widths, stack the problem and editor, turn the index into navigation above the content, and keep verdicts and timings readable without page overflow.
- Keep keyboard focus visible, preserve reading order, label every form field and honor reduced-motion preferences. Never trap Tab inside the editor.
- `/publication` loads the signed-in user's actual classes and paginated labs. Assigned TAs see live processing/review blockers, a review-queue link, refresh and the shared deliberate Publish confirmation. Students get an owner-only result link; admins cannot publish. Completing reviews never releases grades automatically.

## Functional boundaries

The redesign keeps the existing API, session, authorization, hidden-test projections, TA review decisions and production publication gate. The live review queue adds a deliberate Publish confirmation, and the owner-only published result view reads `grades/me`. Judge DTOs and submission projections are unchanged: provisional deductions, checker findings, evidence, unsure history and sample membership never enter the student result projection. It adds no runtime dependency or model call. Tests and evaluation labels remain authoritative.

## TA publication

- The assigned TA's review queue shows deadline, counted-work processing and pending reviews together. An empty page does not mean processing or reviews have finished. A superseded submission still in the queue does not block the current counted work.
- `Publish lab` opens an inline confirmation with focus on **Cancel**. Escape or Cancel returns focus to `Publish lab`. Tab reaches `Publish final grades` for the separate, deliberate action. At 320px the two actions stack and each has a minimum 44px touch target. Successful publication moves focus to the completion status.
- The POST checks current assignment, the server deadline, counted work and pending reviews even if the browser showed stale readiness. The UI announces a refusal and refreshes the queue. The browser tests exercise the live Next.js page with synthetic responses. The Go integration test verifies the real Publish handler and PostgreSQL using synthetic identities.
- The release page uses whole-lab counts, never the length of a findings page. Readiness loads/failures block the action; switching class/lab or session removes the previous confirmation. Connection/5xx/invalid-response retries retain the attempt key; a definite refusal requires a new deliberate attempt. A `lab-already-published` response becomes a terminal status without inventing a publication timestamp. Existing APIs have no TA publication-status read; after a reload this state can only be confirmed by the server on a deliberate attempt.

To repeat the Chromium checks, start Next.js at loopback port 31061 with `npm run dev --workspace @leetkob/web -- --port 31061`. In a second shell from the repository root, install the optional browser tooling outside the project and run the focused tests:

```bash
export TA_PUBLISH_PLAYWRIGHT_DIR="$(mktemp -d)"
export PLAYWRIGHT_BROWSERS_PATH="$TA_PUBLISH_PLAYWRIGHT_DIR/browsers"
npm install --prefix "$TA_PUBLISH_PLAYWRIGHT_DIR" --no-save --ignore-scripts playwright@1.65.1
node "$TA_PUBLISH_PLAYWRIGHT_DIR/node_modules/playwright/cli.js" install chromium --only-shell
node --test scripts/browser/ta-publish.test.mjs
node --test scripts/browser/release-results.test.mjs
```

Release-page test design and local real-API verification:
[`docs/evidence/release-results.md`](../evidence/release-results.md).

## Student result visibility

- `/live/labs/[labId]/result` reads the private `grades/me` endpoint. A reviewed but unpublished lab displays an empty result. After Publish, enrolled students see their own final and formula grades and TA-confirmed deductions. Students in other classes see the generic not-found page.
- The judge and submission views keep their existing fields. The published result comes from its own response, which contains no provisional verdicts or private review evidence.
- Grade reads bypass the HTTP cache. The browser scopes the result query to its current session, cancels obsolete reads and hides the previous result during revalidation. Login and successful logout notify other tabs of the session change using a random marker. The marker contains no account, grade or session credentials. Other tabs clear cached data and discard their previous CSRF proof.
- Run `node --test scripts/browser/published-result.test.mjs` with the browser setup above. It exercises the Next.js result page with synthetic HTTP responses. The PostgreSQL HTTP integration test covers actual Publish, class and owner authorization, the exact grade response, and logout session revocation.
