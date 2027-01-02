# LeeTKOB practice workspace — shared visual foundations

The approved replacement direction is **The usual**, documented in [DESIGN.md](../../apps/web/DESIGN.md). Phase 2.1 introduces a cool-neutral canvas, navy ink, indigo actions and existing semantic status pairs, with the locally bundled Host Grotesk. Lab browsing and the description/editor split retain their existing workflows. The route-by-route redesign is staged; previously verified behavior below remains the intended contract, not a claim that all regression checks ran on the new styling.

## Implementation

| Layer                          | File                                      | Responsibility                                                       |
| ------------------------------ | ----------------------------------------- | -------------------------------------------------------------------- |
| Shared design tokens           | `apps/web/app/design-tokens.css`          | Theme colors, semantic states, type, spacing, radii and motion       |
| Shared native controls         | `apps/web/app/controls.css`               | Common button, link, field, focus, invalid and disabled treatments   |
| Reusable React controls        | `apps/web/components/ui/`                 | ActionButton, ActionLink, InputField, SelectField, TextareaField     |
| Shared data presentation       | `apps/web/app/data-surfaces.css`          | Panels, lists, status cues, table/scroll regions and tabs            |
| Reusable data components       | `apps/web/components/ui/`                 | Native record, table, code, pagination and tab primitives            |
| Workspace chrome               | `apps/web/app/workspace-shell.css`        | Masthead, role navigation, account actions, responsive frame         |
| Route recovery                 | `apps/web/app/recovery.css`               | Named error regions, safe actions and static loading skeletons       |
| Compatibility and components   | `apps/web/app/globals.css`                | Shared aliases, forms, catalog and split editor                      |
| Assessment component structure | `apps/web/app/live/live.css`              | Existing authoring, review, class and submission component structure |
| Assessment theme               | `apps/web/app/live/practice.css`          | Existing practice route geometry and controlled migration exceptions |
| Shared shell                   | `apps/web/components/app-shell.tsx`       | Masthead, persistent workspace index, reading order and footer       |
| Session boundary               | `apps/web/components/live/live-shell.tsx` | Existing sign-in, sign-out and protected-query clearing              |

`apps/web/app/live/theme.css` retains the earlier Press proof theme as an unimported historical implementation. It is not layered over the practice theme.

## Typography and palette

Host Grotesk is bundled locally in `apps/web/public/fonts/` with its SIL Open Font License and registered as `LeeTKOB Host`. Use readable body text, explicit control sizes and the shared heading/metadata scale. Monospace is reserved for source code and structured data.

| Token                    | Value                               | Use                                            |
| ------------------------ | ----------------------------------- | ---------------------------------------------- |
| `--lk-canvas`            | `#fafbfc`                           | Page canvas                                    |
| `--lk-surface`           | `#ffffff`                           | Working surface and legacy `--dp-color-ground` |
| `--lk-ink`               | `#162039`                           | Text and strong rules                          |
| `--lk-surface-subtle`    | `#eaeff7`                           | Supporting surfaces                            |
| `--lk-primary`           | `#3658cf`                           | Primary actions, selection and focus           |
| `--lk-muted`             | `#56637a`                           | Secondary text                                 |
| `--lk-control-border`    | `#718198`                           | Interactive control boundary                   |
| `--lk-font-sans`         | `"LeeTKOB Host", Arial, sans-serif` | Interface typography                           |
| `--lk-radius-control`    | `8px`                               | Shared controls                                |
| `--lk-radius-panel`      | `14px`                              | Representative public/account panels           |
| `--lk-control-height`    | `44px`                              | Minimum target                                 |
| `--lk-duration-feedback` | `150ms` / `0s` reduced motion       | Quiet state feedback                           |

Avoid floating cards, shadows, gradients, translucent layers, ornamental backgrounds and decorative fonts. Status must carry readable text as well as a marker or color.

Pair each `--dp-status-*` text color with its light `-surface` token. Use green for success, amber for waiting or action required, blue for progress or information, red for errors or failed checks, and slate for inactive states. Keep numeric grades in the primary ink color.

For ordinary form controls, use the typed native components documented in [DESIGN.md](../../apps/web/DESIGN.md#components-native-controls). Their labels, descriptions and error messages are linked with native IDs, and pending actions remain disabled until the caller's real request finishes. Keep account password reveal, file dropzones, the code editor and release confirmation on their dedicated patterns. Shared styling does not replace the existing submission guard, authorization or API validation.

## Layout and behavior

- All routes inherit the shared design foundations. The legacy `--dp-*` and live workspace aliases bridge existing styles to the new tokens; new styles should prefer the `--lk-*` roles. Preserve semantic page headings, readable controls, 44px target height, generous grouping and visible keyboard focus. Workspace routes retain role-specific navigation. Existing API/authorization states remain the source of truth.
- Sign-in and registration share the compact standalone, single-column card. Switching between them retains the named account-card transition when motion is enabled. Verification uses a bounded single-task panel or recovery region inside the existing workspace shell. Invitation acceptance retains the separate account frame until its dedicated redesign.
- The `/live` sign-in variant uses a compact, tokenized account card with full-width native controls and a labelled password visibility toggle; the registration card retains the same named transition. Keep the identity and fields concealed during initial session checking and sign-out, display only the confirmed name and role, and offer dashboard or account switching without inventing account actions. Keep entered email after a rejected attempt, clear and conceal attempted passwords, suppress duplicate submissions, and announce controlled errors rather than reflecting arbitrary API problem details. Restore focus to the password after a failed sign-in, to the next available action after an explicit session retry, and to email after switching accounts.
- Registration treats a `202` as an accepted request, never proof that an account exists or that mail was delivered. The receipt retains the submitted address in transient state for explicit resend, exposes neutral inbox instructions, and returns focus to the editable email when the user chooses another address. Verification keeps the fragment token in the existing client adapter, not in markup, storage, or the URL after consumption. The bounded form preserves native name/password constraints and explicit password visibility; pending requests disable duplicate operations and clear attempted passwords after a response. A contracted unavailable-link conflict replaces credential controls with safe registration and sign-in destinations. Recoverable failures retain the display name and return focus to Password; ambiguous outcomes offer sign-in without asserting creation success. Neither route reflects arbitrary API problem text or adds an authentication capability.
- Classes are presented as readable class links; compact class rows pair a clear identity with the next action. Catalog lab rows become labelled stacked records on narrow screens. Admin TA and invitation tables retain labels, wrap long email addresses and keep actions visible rather than clipping columns.
- Create lab has a four-step section index and clear problem, schedule, constraints and tests groups. Its submit action follows the form in document flow; it never floats over fields while the user is editing.
- Review queue summaries distinguish whole-lab pending reviews, processing state and the currently loaded page count. Evidence/source and decision areas keep their hierarchy; administrator observers see no decision actions.
- Publication and grade views keep their existing confirmed-publication and owner-only boundaries. Their status summaries, empty states and tables use the same content width and type hierarchy as other workspace routes.
- Global and `/live/not-found` states explain the recovery path. The app-level fallback is now themed and includes a single page heading.
- `scripts/browser/ui-pages.test.mjs` verifies representative public, signed-out and role-specific routes at 320px, 768px and 1440px with synthetic API responses. It asserts no horizontal overflow, no undersized visible controls, exactly one main heading, no browser exceptions and no mutations during inspection.
- The landing and workspace mastheads stay at the top when scrolling, and the vertical workspace navigation stays below the masthead. In-page links leave space for the masthead above their targets.
- The landing uses the approved two-column composition, with the shared Sign in action and real Labs link in the masthead, a labelled read-only C++17 specimen and sample result, and an ordered three-step workflow. At narrow widths the action precedes the specimen and the steps stack. The dark filename strip frames the existing light, syntax-highlighted code surface; retain the previous black/red preview interaction and shared account-card transition until the visual browser contract can be updated explicitly. The sample remains illustrative, never a live submission or published grade.
- The `/labs` catalog uses the established Operate direction: a compact role-specific header, legitimate role actions, then a grouped class-first toolbar with native Class and Search controls, four stable-size availability buttons and a clear-filter action that returns focus to Search. Results name the selected class and explicitly count only loaded/matching records; never invent a class-wide total. Availability is informational; the API determines submission eligibility.
- `LabCatalogView` composes the shared controls, status, data region, loading, feedback and recovery components. Its scoped `lab-catalog` container stacks the toolbar and all four labelled data fields when the content column is narrow, preserving native table roles, full wrapping titles and 44px targets. A zero-record page with a continuation is not necessarily an empty class. Preserve loaded records on transient pagination/refresh errors, but conceal records and role actions on access denial. Guest/no-class/loading states use the existing recovery vocabulary rather than example records.
- On wider screens, show the description, constraints and samples beside a line-numbered C++17 editor. Reuse the existing submission projection and polling for inline results and the dedicated submission route.
- At narrower widths, stack the problem and editor, turn the index into navigation above the content, and keep verdicts and timings readable without page overflow.
- Keep keyboard focus visible, preserve reading order, label every form field and honor reduced-motion preferences. Never trap Tab inside the editor.
- PR #79 established the white editor, black submission action and red lab summary rule. Phase 2.1 retains the explicitly asserted submission/summary colors and landing preview interaction until the respective route migrations can update their visual specifications. Syntax colors are confined to source display. The legacy visual assertions and all functional tests remain unchanged.
- Problem sections use linked ARIA tabs/panels with Arrow Left/Right and Home/End navigation. The visible title and deadline remain outside the tabs. Students get a published-grade link and, on stacked layouts, a shortcut that focuses the editor.
- The C++17 editor mirrors plain textarea input with display-only syntax spans and synchronized line numbers. React escapes source text; it is never inserted as HTML or executed. Forced colors hide the mirror and keep native textarea text visible. Clear code has a one-step undo, editing disables that undo, and source over 65,536 UTF-8 bytes is visibly marked and cannot be submitted.
- Accepted submissions focus the inline result heading. Embedded results reuse the existing safe student projection without duplicating the page heading. The dedicated submission view retains administrator observation and TA role guidance.
- The editor restores drafts saved on the current browser for the signed-in student and lab. Clear code clears the saved draft, and Undo clear restores it. If another tab has changed the saved version, the editor asks the student which version to keep.
- The student-only Submissions tab loads the lab's owner-scoped history in receipt order with a cursor, a text and color verdict, and a link to each submission.
- The compact lab navigation adapts to the current role's item count. Staff retain the read-only lab panel and links to review evidence/class labs, never a student editor or another student's grade link.
- `/publication` loads the signed-in user's actual classes and paginated labs. Assigned TAs see live processing/review blockers, a review-queue link, refresh and the shared deliberate Publish confirmation. Students get an owner-only result link without private queue reads. Administrators can observe readiness and review evidence, but receive no Publish controls or student result links. Completing reviews never releases grades automatically.

## Contextual feedback and confirmation

Phase 2.4 adds `apps/web/app/feedback.css` and the `Feedback` / `InlineConfirmation` primitives under `apps/web/components/ui/`. The same semantic token pairs and full-border message treatment now cover account recovery, lab authoring, submission feedback, reviews, grade adjustments and operations. Read and mutation failures remain visible with their existing recovery actions. Use announcement urgency independently from color. Do not use an auto-dismissed toast for important or ambiguous outcomes.

The publication group is intentionally inline and non-modal, not a focus trap. Cancel receives initial focus; Escape cancels while idle. Once submitted, the two controls disable and focus moves to the visible waiting status. On cancellation focus returns to the opening button if enabled; on a changed gate it goes to the blocking description; on a confirmed publication it goes to the completion status. A missing or ambiguous reply is not success. Retry the same attempt with its existing idempotency key under the existing API rules. See [Phase 2.4 verification](../../openspec/changes/redesign-web-experience/phase-02-feedback.md) for component evidence and remaining authenticated checks.

## Route recovery

- Use `RecoveryPanel` and `PageLoading` for initial loading, whole-region read failure, 404, access denial, and invalid or missing link recovery. Keep inline feedback for active forms and mutations.
- Preserve the heading hierarchy, role-appropriate destinations and generic concealed-resource messages. Loading exposes status text, not fictitious data; recovery actions remain native links or read-only retry buttons.
- For access-related read errors, replace the protected list/controls instead of rendering them beside the error. Transient pagination failures can retain previously authorized items. The UI is not an authorization boundary, and an unknown publication outcome must still use the existing idempotency and readiness rules.

## Shared design reference and session identity

- `apps/web/DESIGN.md` is the canonical design system: colors, type, layout, depth, shapes, components, and usage rules. Its companion `apps/web/.impeccable/design.json` supplies ten self-contained component specimens based on the shared React markup and CSS, with token metadata and the Impeccable-stamped design fingerprint. The specimens are illustrative, not interactive implementations or permission checks.
- Use the native shared controls (`ActionButton`, `ActionLink`, `InputField`, `SelectField`), `DataRegion`, `TabList`/`TabPanel`, status and feedback components, `InlineConfirmation`, `WorkspaceNavView`, and `RecoveryPanel` before creating route-specific variants. Keep labels concrete, minimum control targets 44 CSS pixels, and accessible selected, disabled, pending and error states independent of color alone.
- Identity reads in chrome, catalog, classes, role presentation, and sign-in use the same `currentUserKey(cacheScope)` tuple as the existing protected routes. Only a successful current-session identity read is displayed by chrome, catalog, and sign-in; a query error may still retain older data internally. Catalog queries also carry the session scope. Clear protected queries and advance the scope even when browser session storage is unavailable. The per-tab CSRF value can remain in memory for the current session; storage failure is never permission to perform a mutation without the required proof.
- When shared components or documented tokens change, update the canonical design and applicable specimens together, then run the installed Impeccable `design-sidecar stamp` from `apps/web`. The web unit suite checks token parity, required sections, self-contained specimen metadata and the stamped fingerprint. Review the rendered specimens and test the actual routes separately; a design reference is not a substitute for authenticated browser regression.

## Functional boundaries

The redesign keeps the existing API, session, authorization, hidden-test projections, TA review decisions and production publication gate. The live review queue adds a deliberate Publish confirmation, and the owner-only published result view reads `grades/me`. Judge DTOs and submission projections are unchanged: provisional deductions, checker findings, evidence, unsure history and sample membership never enter the student result projection. It adds no runtime dependency or model call. Tests and evaluation labels remain authoritative.

## TA publication

- The assigned TA's review queue shows deadline, counted-work processing and pending reviews together. An empty page does not mean processing or reviews have finished. A superseded submission still in the queue does not block the current counted work.
- `Publish lab` opens an inline confirmation with focus on **Cancel**. Escape or Cancel returns focus to `Publish lab`. Tab reaches `Publish final grades` for the separate, deliberate action. At 320px the two actions stack and each has a minimum 44px touch target. Successful publication moves focus to the completion status.
- The POST checks current assignment, the server deadline, counted work and pending reviews even if the browser showed stale readiness. The UI announces a refusal and refreshes the queue. The browser tests exercise the live Next.js page with synthetic responses. The Go integration test verifies the real Publish handler and PostgreSQL using synthetic identities.
- The release page uses whole-lab counts, never the length of a findings page. Readiness loads/failures block the action; switching class/lab or session removes the previous confirmation. Connection/5xx/invalid-response retries retain the attempt key; a definite refusal requires a new deliberate attempt. A `lab-already-published` response becomes a terminal status without inventing a publication timestamp. Existing APIs have no TA publication-status read; after a reload this state can only be confirmed by the server on a deliberate attempt.

Follow the [browser setup](../../scripts/LOCAL.md#browser-regression) to start the production web app on loopback and install Chromium. From the repository root, run the focused checks with the pinned Playwright version.

```bash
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

## Verified onboarding screens

- `/onboarding/register` sends only the normalized email and always shows the same accepted state.
- `/onboarding/verify` reads the single-use token from the URL fragment, strips it before use, and posts it only in the JSON body. A reload without the fragment asks for the email link again.
- `/invitations/accept` never enrolls on GET. It offers inline sign-in for the invited email, then an explicit Join action with CSRF and an idempotency key.
- `/live/classes/[classId]/invitations` is limited to the assigned TA and shows status plus honest mail state (`queued`, `sending`, `accepted`, `failed`); `accepted` means the SMTP server accepted the message, not inbox delivery.
- `/admin/classes` is admin-only: class counts, TA list with `verified`/`operator` provenance, assign by verified email and remove. Role conflicts are explained without exposing another account's data.
- Run `node --test scripts/browser/onboarding.test.mjs` with the browser setup above. The synthetic fixtures cover registration, fragment-token verification, invitation acceptance, TA issue/revoke and admin assign/remove.
- `/onboarding`, `/invitations` and `/admin` wrap their pages in the same `live-workspace practice-tools` shell and import `live.css`/`practice.css`, so public forms and admin tables keep the workspace typography, controls and focus styles.
- The admin screen uses a two-column class/email grid that stacks below 720px, keeps student/TA counts visible, renders verification provenance as a status marker, and fixes table column widths so the email, timestamp and Remove action remain visible without horizontal scrolling. Empty TA/invitation lists explain the next action.
- Auth screens use a bounded panel; incomplete verification/invitation links offer a direct recovery action instead of a bare error line.
- The verification and invitation routes share the 31rem account-task frame with responsive native form controls and ordinary workspace navigation. The invitation entry explicitly separates sign-in from joining, identifies the currently confirmed student before showing Join, and never displays the token, unconfirmed class details or raw problem text. The switch-account link goes to the existing sign-in screen and explains that the student must reopen the original invitation.
- Hide Join when identity cannot be established or the account role is incompatible. Scope pending attempts and receipts to the session epoch and verified identity. Keep the same idempotency key for an ambiguous transport, server or malformed-receipt outcome; show Retry join rather than success. A confirmed receipt distinguishes a new membership from an already-active membership. Use a labelled, non-wrapping password visibility control, native pending buttons, and purposeful keyboard focus after sign-in, rejection, and receipt.

## Role-based workspace

- The public introduction at `/` presents an example C++17 lab and links to sign-in at `/live`.
- Sign-in, the signed-in card, and the account menu lead to the role-specific overview at `/live/dashboard`. The class selector scopes the overview. Students see their latest local draft and open labs ordered by deadline. Teaching assistants and administrators see whole-lab review counts and release checks, with links to existing review and release screens.
- Signed-in navigation includes Overview alongside the existing role destinations. Administrators see Labs, Classes, Release results and TA administration; teaching assistants see Classes and Release results; students and signed-out visitors see Labs and Classes.
- Phase 2.5 centralizes that exact destination list in `lib/live/workspace-navigation.ts`. Use `WorkspaceNavView` for native links and `aria-current="page"` on an exact destination or `aria-current="location"` for a detail view. Class details stay with Classes; lab and submission deep links stay with Classes for TA and Labs for the other existing destination sets. A selected destination does not grant authorization, and no Operations link is added merely because an account is an administrator.
- The workspace masthead presents the current user's dashboard link, name, role and a consistently sized Sign out action inline. Avoid a popup that hides recovery or sign-out. Missing CSRF proof retains Sign in again. An error or closing session cannot render the previous role from cached identity data. At small widths the account row wraps below the wordmark and all available destinations remain visible as a grid, never a horizontally scrolling strip. The lab-specific red accent no longer affects shell navigation; editor and summary migration remains a separate task.
- Administrators are read-only observers across the workspace: they can open every class, lab, review queue, submission, invitation list, result-page notice and live publication-readiness page, but mutations stay with the owning role. Lab creation, invitations, decisions, publish and student submission controls are hidden for administrators. The API enforces the same boundary: admin reads are allowed on those routes, while TA/student mutation handlers keep their role checks.
- Student grades remain owner-only even for administrators. `/live/labs/[labId]/result` shows the administrator a read-only explanation and a link to the review evidence instead of another student's grade.
- Each page states whose view it is. Teaching assistants see “Teaching view” context on classes and labs, a read-only lab preview with a link to the private review queue, and TA-only invitation/create-lab screens. Students see the submission editor and their own published result. Administrators see “Administrator view” context and read-only controls.
- `RoleGate` and `RolePanel` live in `components/live/role-gate.tsx`; destinations and labels live in `lib/live/roles.ts`. The guard is a UX boundary only. The API remains the authority for authentication and authorization, and hidden controls are never treated as access control.
- Wrong-role access to action-only screens such as invitation acceptance and create-lab renders an explanatory panel with a role-appropriate next action rather than a generic not-found page.
- The lab catalog introduction follows the signed-in role. The workspace rail shows the available destinations and highlights the current section.

## Lab file imports in Create lab

### Constraints

- Constraints are imported from one JSON file instead of two fixed editors. The documented shape is `{ "constraints": [{ "id", "text", "deduction" }] }`; a bare array is accepted and extra top-level fields are ignored.
- The parser trims IDs, enforces the API's letter-first ID pattern and uniqueness, requires 1–4096 characters of text, accepts deductions from 0 to 10 with at most two decimals, and enforces 1–20 constraints.
- The form shows the imported file name, rule count, total deduction and a preview with each rule's ID, deduction and text. A failed import keeps the previous constraints and displays the parser error. `/constraint-file-example.json` is a downloadable template.

### Tests

- Tests are imported from one JSON file instead of being typed row by row. The documented shape is `{ "tests": [{ "id", "input", "expectedOutput", "sample" }] }`; a bare array is accepted and extra top-level fields are ignored.
- The parser trims IDs, requires unique IDs up to 64 characters, accepts empty input/output strings, enforces 1–500 tests and the 10 MiB combined payload, and rejects unknown per-test fields so the browser does not build a body the API will refuse.
- The form shows the imported file name, test count, sample/hidden split, payload size and a scrollable preview with per-test byte sizes. A failed import keeps the previous tests and displays the parser error. `/test-file-example.json` is a downloadable template.

### Shared behavior

- Both import controls are drag-and-drop zones that also open the file picker, with collapsible format examples and native validation. They follow the bulk-import pattern used by HackerRank, DOMjudge/Kattis and Polygon, while keeping the per-test `sample` flag that those systems express through separate directories or checkboxes.
- Parsing is client-side only. The API still receives the standard `constraints` and `tests` arrays and remains authoritative for validation and storage.
