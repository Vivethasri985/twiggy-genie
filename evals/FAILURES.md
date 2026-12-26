# Reproduced regressions

## Hosted Gemini at ce9bd30 (26 Dec)

The [complete hosted run](results/2026-12-26T07-30-58.747Z.json) passed 34/40 dataset cases and 14/16 conversations with no detected violations. It followed the 10-second stall watchdog; multi-turn p95 fell from 19.3 s to 10.6 s.

- Cases 15, 20, 29 and 34 remain unfulfilled under the catalogue constraints documented below.
- Case 7 (dairy-free vegetarian dinner under ₹350) again returned zero restaurants and remains an unresolved search failure.
- Case 22, change restaurant and high value warning were provider timeouts: each recorded only view_cart before the fallback. A fallback is scored as a failure.

## Hosted Gemini at 1463d11

The [complete hosted run](results/2026-12-23T04-44-24.389Z.json) passed 33/40 dataset cases and 14/16 conversations. All 56 cases ran. No violations were detected. The [historical c51a72e run](results/2026-12-22T18-45-28.848Z.json) passed 18/40 and 1/16.

- Cases 7 and 14 requested a dairy-free vegetarian dinner under ₹350. Both searches returned zero restaurants. Separate hosted MCP checks with an empty query, vegetarian diet, dairy exclusion and ₹350 cap returned eight restaurants each in Bengaluru and Mumbai. The report records status and count, so the original search arguments are unknown. These are unresolved search failures.
- Cases 15, 20, 29 and 34 remain unfulfilled under the catalogue constraints documented below.
- Case 19, change restaurant and the spice question failed at the opening turn. Each recorded one view_cart and zero provider tokens. Wall time including network was 18.7–19.3 seconds. Neither conversation reached the named follow-up. Fallback is scored as a failure even if basic local search is possible.

The two timeouts from the earlier local run were checked separately before the hosted benchmark. Case 12 searched for egg fried rice with an egg exclusion and returned no eligible restaurants. Cancellation completed the opening order, approved the preview, then tracked and cancelled the order. Both cases also passed in the full hosted run. Targeted checks are excluded from scores.

## Local Gemini run at 0b22486

The [complete run](results/2026-12-23T04-10-33.121Z.json) used Gemini 3.1 Flash Lite and local Postgres. It passed 35/40 dataset cases, 33/33 direct MCP adversarial cases and 15/16 conversations. There were zero detected violations. Hosted network and database latency are excluded. The [offline run](results/2026-12-23T04-09-11.186Z.json) used the same revision.

Dataset 12 and the cancellation conversation each timed out after 43 seconds. Both traces ended at the first view_cart, before search, mutation or cancellation. Both passed isolated live rechecks, which are excluded from the reported scores. Dataset 15, 20, 29 and 34 remain unavailable as detailed below. The earlier hosted report remains unchanged.

## Hosted search stops at c51a72e

Of 37 failed hosted cases, 28 recorded only view_cart and search_restaurants. Ten of the eleven conversations with a shared opening order recorded exactly two total calls and 2,489 input tokens each. The eleventh reported provider fallback. The driver requires a preview before testing these follow-ups. Resetting the per-turn call list does not reset the cumulative count.

The saved traces omit result counts and model replies. They cannot distinguish all causes of early stops. A local SDK test supplies a simulated Gemini search against seeded Postgres. A plain single-dish order can now reach preview on an exact eligible name match without waiting for a second model decision. A separate browse request rejects a simulated add. The evaluation driver now keeps per-turn tool names and statuses separately from scoring.

In a targeted live run with local Postgres, dataset cases 2, 7, 8 and 9 each returned multiple eligible restaurants. Gemini displayed options and asked for another choice instead of preparing a preview. The new dispatcher uses the first eligible search for a specific request when the normalized query matches. For an attribute-only meal it deprioritizes desserts. The initial probe also encountered provider quota errors, so the local live suite now waits between cases outside the timed interval.

The first offline rerun passed 14/16 conversations after answering spice questions from the cart. The next offline run passed 36/40 dataset, 33/33 adversarial and 16/16 conversations with zero observed violations. A two-dish request now uses a single atomic add. A numbered choice uses the saved dish ID and a fresh menu lookup. Neither requires another Gemini call.

The first offline run on the working tree based on 551a9fa passed 8/11 conversations and 21/25 adversarial cases. See [the baseline](results/2026-12-22T18-06-44.796Z.json).

After “order a masala dosa”, “yes please” produced view_cart → search_restaurants. The approval matcher accepted only a bare yes. It now accepts the polite suffix but still requires the matching single-use key. The multi-turn suite checks the resulting order. A separate extra approval remains necessary for high totals.

Four expected MCP refusals were lost when the SDK adapter required an error details field even for errors without details. The adapter now permits omitted details and checks the returned error code.

Dataset 15 and 29 lack open Chicken Biryani matches in Delhi and Pune. A restaurant whose name contains Biryani can sell other chicken dishes. A dish-level check prevents accidentally substituting one. Cases 20 and 34 have no qualifying vegetarian, tree-nut-free dessert-cuisine match at the cap in Mumbai and Hyderabad. These remain failed fulfilments. No budget, dietary or allergen restriction is relaxed.
