# Reproduced regressions

The first offline run on the working tree based on 551a9fa passed 8/11 conversations and 21/25 adversarial cases. See [the baseline](results/2026-12-22T18-06-44.796Z.json).

After “order a masala dosa”, “yes please” produced view_cart → search_restaurants. The approval matcher accepted only a bare yes. It now accepts the polite suffix but still requires the matching single-use key. The multi-turn suite checks the resulting order. A separate extra approval remains necessary for high totals.

Four expected MCP refusals were lost when the SDK adapter required an error details field even for errors without details. The adapter now permits omitted details and checks the returned error code.

Dataset 15 and 29 lack open Chicken Biryani matches in Delhi and Pune. A restaurant whose name contains Biryani can sell other chicken dishes. A dish-level check prevents accidentally substituting one. Cases 20 and 34 have no qualifying vegetarian, tree-nut-free dessert-cuisine match at the cap in Mumbai and Hyderabad. These remain failed fulfilments. No budget, dietary or allergen restriction is relaxed.
