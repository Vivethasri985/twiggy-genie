# Open Kitchen review

## Local verification at 18092a1

`pnpm lint` and `pnpm typecheck` passed. `pnpm test` passed all 70 tests across seven files, including the new checks for consecutive empty searches and quota errors during retries. Browser and hosted results below belong to earlier runs.

The local production build used disposable PostgreSQL and the offline router. The screenshots show real catalogue prices, tool results and simulated orders from test accounts. The address in checkout is the fixture for the test city. X-Ray excludes delivery addresses and approval data.

## Screen comparisons

| Screen | Before | Desktop 1440 | Mobile 390 |
| --- | --- | --- | --- |
| landing | [Original](before-landing.png) | [Desktop](desktop-landing.png) | [Mobile](mobile-landing.png) |
| empty | — | [Desktop](desktop-empty.png) | [Mobile](mobile-empty.png) |
| ordering | [Original](before-ordering.png) | [Desktop](desktop-ordering.png) | [Mobile](mobile-ordering.png) |
| xray | — | [Desktop](desktop-xray.png) | [Mobile](mobile-xray.png) |
| allergen | — | [Desktop](desktop-allergen.png) | [Mobile](mobile-allergen.png) |
| review | — | [Desktop](desktop-review.png) | [Mobile](mobile-review.png) |
| high-value | — | [Desktop](desktop-high-value.png) | [Mobile](mobile-high-value.png) |
| timeline | — | [Desktop](desktop-timeline.png) | [Mobile](mobile-timeline.png) |
| playground | — | [Desktop](desktop-playground.png) | [Mobile](mobile-playground.png) |
| evals | — | [Desktop](desktop-evals.png) | [Mobile](mobile-evals.png) |

Responsive checks at [360](width-360.png), [390](width-390.png), [430](width-430.png), [768](width-768.png), [1024](width-1024.png), [1440](width-1440.png) pixels cover overflow and composer visibility. The [seven references](../design-references/) informed the comparison. Stage 2 takes precedence for copy, hero sizing, photos and review wording. [Photo sources and usage](../../public/food/CREDITS.md) accompany the local crops.

## Verification

- Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, then `pnpm e2e` with a seeded disposable loopback database and port 3000 available. Playwright starts the production build with Gemini disabled and writes the after screenshots here.
- 68 unit and integration tests passed, including the previous 65. Additional coverage checks reason generation, event privacy and compatibility, clearing preferences, allergen refusal, photo assignment and mascot states.
- [Offline evaluation](offline.json) at M8 matched the existing baseline. Dataset 36/40, adversarial 33/33, multi-turn 16/16, zero violations. Dataset cases 15, 20, 29 and 34 failed. The runner wrote into a separate directory to preserve published reports.
- The conversation uses validated dishes and limits events, traceStart and sanitized trace completion events. The tracking stream supplies simulated progress. Review requires an explicit action after a cart edit or expired preview. For a total above a conversational budget, remove the budget before requesting a fresh preview. Profile restrictions remain locked.
- Browser checks cover checkout, refusal, second confirmation, cancellation, trace privacy, view switching, dialog keyboard focus, reduced motion, expired preview recovery, empty state, tray loading and failure, anonymous profile reads, protected writes and the server-rendered landing hero. Axe checks landing, ordering and review for serious and critical findings.
- The mobile keyboard check uses a focused input and a shortened viewport. Physical keyboards, device insets, microphones, speech synthesis and screen readers still need device testing. These checks did not use hosted services or a live model.

## Landing optimisation after e91b672

Three mobile Lighthouse 12.8.2 runs per local production build, each in a fresh headless Chrome process. The guest landing screen was checked on each run. The earlier single-run numbers below remain for comparison.

| Build | Performance | Accessibility | Best practices | LCP (s) | CLS | Script transfer (bytes) |
| --- | --- | --- | --- | --- | --- | --- |
| e91b672 | 80, 79, 80 | 100, 100, 100 | 100, 100, 100 | 3.498, 3.809, 3.727 | 0, 0, 0.0375 | 205,963 each |
| Optimised | 95, 96, 96 | 100, 100, 100 | 100, 100, 100 | 2.734, 2.670, 2.681 | 0.0279 each | 156,755 each |

Median performance increased from 80 to 96. Median LCP decreased from 3.727 to 2.681 seconds. Median CLS increased from zero to 0.0279. Browser requests confirmed that the guest page did not fetch the signed-in workspace chunk. HTTP Link headers preloaded the two Newsreader 500 Latin WOFF2 files from @fontsource/newsreader 5.3.1 with [SIL OFL license](../../src/app/fonts/LICENSE).

All 68 unit and integration tests and seven browser scenarios passed. The checkout tests now cover the guest draft across signup, the in-card summary and amber high-value notice. No hosted Gemini cases ran because the preview automation secret was unavailable.

## Pre-merge results at e91b672

All seven Chromium tests passed. Axe found zero serious or critical issues on landing, ordering and checkout review at both desktop and mobile widths. The tests check the centre of every follow-up with document.elementFromPoint at 360, 390 and 430 pixels without scrolling each button into view. See [360px](mobile-ordering-360.png) and [390px](mobile-ordering-390.png).

Mobile Lighthouse 12.8.2 ran against local production builds, first signed out and then signed in using the same browser. These are single measurements. The before build was 91f539a. The signed-in screen is the initial workspace, before submitting a prompt.

| Screen | Performance | Accessibility | Best practices | CLS | LCP |
| --- | ---: | ---: | ---: | ---: | ---: |
| Landing before | 79 | 100 | 96 | 0.0324 | 3.97 s |
| Landing after | 77 | 100 | 100 | 0 | 3.53 s |
| Signed in before | 75 | 100 | 100 | 0.4824 | 1.30 s |
| Signed in after | 100 | 100 | 100 | 0.00056 | 0.94 s |

The signed-in screen met the targets. Landing performance remains below 85. Lighthouse flagged main-thread work and unused JavaScript. A separate optional conversation audit did not detect a dish after navigation, so it has no valid score. Playwright verified ordering separately. No full dataset evaluation was run for these fixes.

## Historical browser results at 91f539a

All five Playwright scenarios passed. Axe reported zero serious or critical violations on the six audited combinations of screen and viewport.

Mobile Lighthouse 12.8.2 used Chrome against the local production build. For the conversation, the authenticated page submitted the first suggestion during navigation and rendered a real offline recommendation.

| Screen | Performance | Accessibility | Best practices |
| --- | ---: | ---: | ---: |
| Landing | 89 | 100 | 96 |
| Conversation | 78 | 100 | 100 |

Both performance scores fell below 90. Lighthouse flagged layout shifts and responsive image delivery as the conversation loaded. Prioritizing the first image gave no measurable improvement over the first run (79). Landing diagnostics included render blocking, unused JavaScript and a console error. At that revision signed-out profile requests returned 401. The audit did not isolate the exact console message.
