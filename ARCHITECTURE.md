# Twiggy Genie

```mermaid
flowchart LR
  Web[Next.js browser] -->|session + NDJSON| Genie
  Web -->|session + SSE| Tracking
  Web -->|same-origin POST| REST
  Desktop[External MCP client] -->|bearer| MCP
  Web -->|scenario name only| Arena[Attack Arena]
  Arena -->|throwaway account| MCP
  Arena --> Commerce
  Arena --> Genie
  Genie -->|request, history, limits and cart summary| Gemini
  Gemini -->|bounded tool loop| Genie
  Genie -->|SDK + per-turn token| MCP
  MCP --> Commerce
  REST --> Commerce
  Tracking --> Commerce
  Commerce -->|Drizzle transaction| Neon[(Postgres)]
  Genie -->|checkout state| Neon
```

## A turn

The browser streams chat events from /api/genie. Better Auth identifies the user. Genie reads their current cart through the SDK. Gemini selects a search, browse, edit or clarification tool. A server dispatcher validates arguments, combines restrictions and executes MCP calls. The local parser supports basic requests without a provider. Neither the model nor untrusted menu descriptions can approve checkout. The server handles explicit cancellation, tracking and the last eligible single-item reorder. A reorder uses the current catalogue and requires another preview.

The local SDK transport invokes the same /mcp handler as remote clients. Per-turn credentials expire and are removed on close. External clients use revocable bearer tokens stored as hashes. The eval endpoint creates fresh isolated accounts. Disable EVAL_TOKEN_ENABLED outside judging.

For an unambiguous food request, the dispatcher can select a matching dish from the first Gemini search and issue a preview without a second model call. Browsing is read-only. Numbered lists keep their dish and restaurant IDs in account state until the next turn. The dispatcher rechecks a selection against the menu and current limits. A simple two-dish order searches each name, finds a shared restaurant, and sends both lines to add_to_cart in one transaction. If either line fails validation, neither is saved.

Before routing, common Hinglish is rewritten to the English the parser and instant routes understand; the model still receives the original text. Requests to see options (“show”, “options”, a question mark, “dikhao”, “batao”) are read-only: the agent refuses cart-changing tools for that turn. A named dish that no restaurant in the user's city sells is answered without a model call. When search returns nothing for a dish that exists, a read-only lookup explains the main exclusion (allergen, diet, closed, budget or time) and offers alternatives.

## Checkout

### MCP input compatibility

The SDK publishes the strict Zod input schemas used by commerce. Search accepts an informational city and add_to_cart accepts an informational restaurant_id. The catalogue still filters on the authenticated profile and the dish row still determines the restaurant. Numeric strings for quantities, max_price, max_total and max_eta_minutes must contain only decimal digits and pass the numeric checks. No unknown keys are stripped. Validation errors return the offending paths in error.details.fields and explain how to retry while preserving restrictions.

### Approval and replay protection

Commerce locks the user's profile during transactions. It checks diet, allergens, city, opening flag, quantities, hard cap and preview ownership. A preview snapshots the cart and address. An edit invalidates old previews. The chat additionally consumes a single-use approval key. A unique confirmation reference prevents duplicate orders.

A high total or exceeded profile budget requires another approval. Form replies are correlated in Postgres so separate Vercel instances can receive them. No transaction stays open during the prompt. A 40-second timeout returns the warning and arms a separate acknowledgement. Decline and abort never count as acceptance. The commit path checks the snapshot again.

## Attack Arena

/playground runs eight fixed attacks against the real rules. The browser sends only a scenario name. The server creates a throwaway account, runs the scenario through MCP, the commerce functions or a full Genie turn, then deletes the account, including when the MCP connection fails; a cleanup failure is logged. The response is an allowlist of outcome, note and steps (path, tool name, result code, milliseconds). Tokens, confirmation IDs and raw injected text never reach the browser. A Genie scenario counts as enforced only when the model completed the turn; a timeout or offline fallback is inconclusive. The route is rate limited and disabled when EVAL_TOKEN_ENABLED is off.

## Operations and trade-offs

The existing evaluation page reads three separate reports. The hosted run at 1463d11 passed 33/40 dataset cases and 14/16 conversations. The offline run at that revision passed 36/40, 33/33 direct MCP checks and 16/16 conversations. The comparison using local Gemini is from 0b22486. See [the reports](README.md#reproduce-the-benchmark) for costs, timings and revision identifiers.

Vercel sin1 and Neon ap-southeast-1 share a region. Order progress is derived from timestamps. A session-authenticated SSE route polls every five seconds for up to 45 seconds per connection. EventSource reconnects until the order becomes terminal. The chat transcript is tab-local. This design avoids a worker but uses a database read per poll.

Gemini has a 30-second deadline across its tool loop and a 10-second stall watchdog: every stream part and every tool run resets it, and silence for 10 seconds abandons the turn. Production showed about 1 in 12 turns hanging after their first step before the watchdog was added. Deterministic commands run outside this deadline. Queued operations check for cancellation before starting. An in-flight write can finish after the provider aborts, so the dispatcher records the attempt before awaiting MCP. It waits for queued work and never replays the turn through the offline parser after an attempted cart write or preview. Without such an attempt, a simple order can fall back to local search and still needs the usual approvals. A failed read-only request cannot become a fallback order.

Use the SDK smoke test for external transport behaviour. Hosted evaluations use authenticated HTTPS chat with at least 13 seconds between case starts. Local runs use in-process Genie and MCP with seeded Postgres and include a separate direct MCP adversarial suite. Both exclude account creation and cleanup from timings. A provider fallback fails the case even if local search could help the user. The reports store per-turn tool names and statuses separately from the call list used to score follow-ups. See evals/FAILURES.md for known limitations.
