# Phase 2.1 — Shared visual tokens

2027-01-01 · `codex/redesign-web-experience` · base `2fc2b897124f7aad2f7df45b8b2676e0add10340`

## Implemented

- Established `apps/web/app/design-tokens.css` as the shared palette, type, spacing, controls, focus, state and motion source, imported once by the root layout. Kept the bundled Host Grotesk and system monospace stack; no new runtime dependency.
- Mapped the existing public/auth and workspace tokens to the foundation. Neutral canvas `#fafbfc`, white surfaces, deep navy `#162039`, action indigo `#3658cf`, and distinct semantic state colors carry the approved The usual direction. A stronger, neutral control boundary `#718198` distinguishes input edges on subtle surfaces.
- Updated landing, authentication, shared workspace, practice and operations style rules. Existing API requests, permissions, assessment logic, source editor behavior and navigation remain unchanged. This is token adoption, not final route redesign.
- Preserved the incumbent lab summary red rule, black square submit and landing preview black-to-red interaction as transitional local exceptions; their existing visual assertions are not changed. Later route-specific migration must review those contracts explicitly.
- Replaced the directional seed in `apps/web/DESIGN.md` with the actual token foundation and updated `docs/design/theme.md`. Final shared component documentation and finish review are due later.

## Verification

| Check | Result |
| --- | --- |
| New web token tests | 4/4 passed: palette, normal-text 4.5:1, focus/control non-text 3:1, control target and reduced motion. The initial control-border contrast of 2.99:1 was corrected before the passing run. |
| Web unit suite | 81/81 passed, including the new tests. |
| Targeted ESLint | Passed for root layout and token test, zero warnings. |
| Web production build | Passed, including Next TypeScript checking. |
| Changed-file formatting and `git diff --check` | Passed. |
| Local OpenSpec strict validation | `redesign-web-experience` valid. |
| Official input integrity verification | 128 pinned files verified. No existing test, contract, official input or CI workflow modified. |
| Landing, working-tree preview | Visually inspected at 320, 768 and 1440 CSS px; no horizontal document overflow. The headline accent and primary link computed to `rgb(54, 88, 207)`. |
| Sign in, working-tree preview | Navigated with the real sign-in link; verified desktop and 320 CSS px. Input boundary `rgb(113, 129, 152)`, 8px radius and 48px height; submit indigo, white text and 48px height. No horizontal overflow. No credentials submitted. |
| Authenticated Student/TA/Admin browser regression | Not executed: both selected test modules stopped at import with `ERR_MODULE_NOT_FOUND` for `playwright`. No role fixture pass claimed. |

Preview was built and served locally on port 31061 with an unused local API origin. `/version` returned `{"commit":null}` because this was an uncommitted working-tree build, not a verified deployment or clean revision. Browser observations were not archived as screenshots. Server stopped after inspection.

## Remaining acceptance gate

2.1 stays open until representative authenticated surfaces can be verified using the existing synthetic browser fixtures. No protected browser test was altered to obtain a pass. Phase 1.2's archived baseline is also outstanding. Next implementation package: 2.2, shared accessible native controls. No actual commit recorded by this session because `.git` is read-only in the environment.
