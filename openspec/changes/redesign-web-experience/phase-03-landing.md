# Phase 3.1 - Public landing

## Direction and scope

- Start from the approved **The usual** sketch at `landing-reference.html`, the existing `landing-brief.md` direction contract and the completed Phase 2 design system. This is a code-led continuation using Impeccable's Persuade guidance, not a new visual-world decision.
- Checkout observed before the package: `c0a2edf545feb6833a173a0c185c7348109bdffd`. Owner reported 90/90 browser cases passing at the end of Phase 2; that report does not cover this subsequent working-tree package.
- Keep the existing Next.js server-rendered public page, truthful C++17 specimen, syntax spans, navigation routes, sample values, view transition, role boundaries and grade publication story. No model, API, dependency, authentication or assessment change.

## Implementation and deliberate adaptations

| Approved element | Production treatment |
| --- | --- |
| White masthead, branded navigation and indigo sign-in | Retain the wordmark, use the shared ActionLink for the primary actions, add a real Labs destination. Keep the How it works jump in the hero only, avoiding a redundant second identical link. |
| Large navy and indigo title on the left | Preserve exact heading and offer; put the C++17 fact in the lead rather than a decorative eyebrow. Bundle-provided Host Grotesk remains the display face. |
| Example problem and source with sample output on the right | Inset the existing syntactically highlighted code, label the language and example, show sample input 2 3 and output 5 on a success-tinted strip. No live request or simulated grade. |
| Dark example editor in the sketch | Use a dark file-name strip above the shared readable light code surface. The existing browser assertions require the light syntax palette, and the current environment denied write access to `scripts/browser/ui-pages.test.mjs`. Retain the existing black/red hover/focus rule and reduced-motion behavior rather than changing or weakening the assertions. The modernized preview border/color contract remains a deliberate open visual discrepancy until the owner chooses how to reconcile it. |
| Three steps below | Use a native ordered list with visible sequence numbers, a horizontal reading flow on desktop, and a stacked sequence on narrow screens. Preserve the post-publication condition for final grades. |

The existing canonical tokens and sidecar specimens are unchanged; these landing-specific choices do not replace the shared design language. The owner-selected concept is unchanged and contains no raster assets to reproduce. No exact third-party interface was copied.

## Recorded verification

| Check | Result |
| --- | --- |
| Unit tests | **123/123 pass**; existing tests unchanged. |
| TypeScript and ESLint | Pass on web and new browser test; fixed an explicit `URL` import in the new test. |
| Build | Pass: isolated-source Next 16.4.6 production build, repeated after minimum link-target adjustment. No owner `.next` or generated `next-env.d.ts` edits needed. |
| Rendered static landing | **7/7** viewport/text-scale combinations: 1440, 1280, 1024, 768, 390, 320 CSS px and 320 CSS px with 200% root font size. Used actual Next prerendered HTML and compiled CSS with local bundled font, omitting application scripts; no network navigation/React hydration verified by this method. Checked no document overflow, 44px-minimum link heights, real destination hrefs, sample label and values, source string and success hues, sticky anchor offset, skip-link focus order, legacy hover/focus and reduced-motion rules. Inspected desktop and two narrow captures against the actual approved sketch render. |
| Direct Impeccable capture | The installed `first-viewport` command failed connecting to Chromium's loopback websocket (permission error 10013). Local static evidence is not a live route capture. |
| Impeccable detector and finish review | Source detector exited successfully, with five advisory notices for intentional route-specific fluid heading/brand/lead sizes and compact source type. Independent read-only finish review disposition **fix**: approved composition and mobile ordering are faithful, but live navigation and account-card transition remain unverified, and the legacy black/red preview rule is inconsistent with the intended indigo treatment. |
| Browser navigation | Added `landing-navigation.test.mjs`: real catalog link at 320/1440, keyboard activation, sample data and zero writes; agent's attempt stopped at `page.goto` with `ERR_NETWORK_ACCESS_DENIED`, before assertions. The complete owner-run browser suite is now expected to be 91 cases. |
| Official evaluation | Verified 128 pinned files. No existing browser assertions, API/backend, contracts, official inputs or CI workflows changed. |

## Remaining acceptance

Rebuild the current revision and run all browser tests locally. The screenshot comparison of the actual static build is not proof of route navigation or shared view-transition behavior after hydration. Confirm the legacy preview color exception with the owner or revise its visual contract explicitly when the protected browser test file is editable. Keep task 3.1 open until the remaining checks and review are satisfied. Historical baseline task 1.2 remains outstanding; new screenshots cannot stand in for the incumbent baseline.

## Owner-confirmed browser follow-up

The owner reports 94/94 browser tests passed after applying and committing the catalog typography fixture correction. The local checkout was observed at `1ebba1199dea0dc33c9cb402a36d1cf4a307689a` (77 commits beyond `main`). This closes the browser-navigation and shared-transition gate at the owner-reported level, not a verified running-server SHA or CI result. The rendered landing's documented preview palette discrepancy still needs explicit visual reconciliation; retain that open item for Phase 8 rather than claiming the owner accepted the exception by reporting the tests green. Historical baseline 1.2 remains open.
