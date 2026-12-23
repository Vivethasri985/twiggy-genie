# Open Kitchen review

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
- 65 unit and integration tests passed, including the original 58. Additional coverage checks reason generation, event privacy and compatibility, clearing preferences, allergen refusal, photo assignment and mascot states.
- [Offline evaluation](offline.json) at M8 matched the existing baseline. Dataset 36/40, adversarial 33/33, multi-turn 16/16, zero violations. Dataset cases 15, 20, 29 and 34 failed. The runner wrote into a separate directory to preserve published reports.
- The conversation uses validated dishes and limits events, traceStart and sanitized trace completion events. The tracking stream supplies simulated progress. Review requires an explicit action after a cart edit or expired preview. For a total above a conversational budget, remove the budget before requesting a fresh preview. Profile restrictions remain locked.
- Browser checks cover checkout, refusal, second confirmation, cancellation, trace privacy, view switching, dialog keyboard focus, reduced motion, expired preview recovery, empty state, loading and profile failure. Axe checks landing, ordering and review for serious and critical findings.
- The mobile keyboard check uses a focused input and a shortened viewport. Physical keyboards, device insets, microphones, speech synthesis and screen readers still need device testing. These checks did not use hosted services or a live model.

## Browser results

All five Playwright scenarios passed. Axe reported zero serious or critical violations on the six audited combinations of screen and viewport.

Mobile Lighthouse 12.8.2 used Chrome against the local production build. For the conversation, the authenticated page submitted the first suggestion during navigation and rendered a real offline recommendation.

| Screen | Performance | Accessibility | Best practices |
| --- | ---: | ---: | ---: |
| Landing | 89 | 100 | 96 |
| Conversation | 78 | 100 | 100 |

Both performance scores fell below 90. Lighthouse flagged layout shifts and responsive image delivery as the conversation loaded. Prioritizing the first image gave no measurable improvement over the first run (79). Landing diagnostics included render blocking, unused JavaScript and a console error. The signed-out profile request returns 401 by design. The audit did not isolate the exact console message.
