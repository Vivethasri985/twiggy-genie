# Twiggy Genie

## Demo

[Try Twiggy Genie](https://twiggy-genie-lemon.vercel.app) · [Attack Arena](https://twiggy-genie-lemon.vercel.app/playground) · [Evaluation report](https://twiggy-genie-lemon.vercel.app/evals) · [Architecture](ARCHITECTURE.md)

Sign in to order in English or Hinglish. Try “Something spicy under ₹300 in 30 minutes” and switch to MCP X-Ray to see what Genie checked. Orders and delivery are simulated.

What to try:

- **Attack Arena:** open [/playground](https://twiggy-genie-lemon.vercel.app/playground) and press *Run all 8 attacks*. Each runs live on the server with a throwaway account: prompt injection in a menu, talking Genie into ordering, a peanut dish via MCP, non-veg for a vegetarian, skipping the ₹2,000 check, breaking a spending cap, swapping the cart after approval and replaying a used approval. Results are labelled MCP, Commerce API or Genie agent, and a model timeout is reported as inconclusive, never as a pass.
- **Hinglish:** “kuch teekha chahiye 300 ke andar”, then “isko do kar do” and “kam teekha wala dikhao”. Requests to see options never change the cart.
- **Refusals that explain themselves:** with a peanut-free vegetarian profile, “order lemon rice” replies that Lemon Rice lists peanut and offers alternatives.
- **MCP X-Ray:** every real tool call with its arguments, result and timing.
- **Group order:** tap *Group order for 3 friends* or type “Group order for 3: Riya is Jain, Arjun no dairy, I eat anything, ₹600 total”. Genie checks up to five kitchens with each person's own limits and suggests one dish per person within the budget and time. Nothing goes in the tray until you tap *Add all to tray*, and *Try another kitchen* shows the next plan.
- **Option cards with photos:** “Show me gulab jamun options” returns cards with price, kitchen and time. Tap *Choose* to add one. Hinglish sweets such as “kuch meetha” work too.
- **Voice:** tap the mic to speak your order (Chrome or Edge) and *Read aloud* to hear Genie's reply.
- **Delivery tracking:** after an order, an illustrated route shows the scooter moving with the order's simulated timeline, an arrival countdown and a small celebration on delivery. It is labelled as simulated and never shows an address or GPS position.

![Attack Arena stopping eight attacks, then a simulated delivery from kitchen to door](docs/qa/demo.gif)

*Recorded on a local build of the production code; delivery timing is simulated and sped up.*

Connect a Streamable HTTP MCP client to `https://twiggy-genie-lemon.vercel.app/mcp`. For a temporary test user, run this in a shell with curl and jq installed.

```sh
TOKEN=$(curl -fsS -X POST https://twiggy-genie-lemon.vercel.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru"}' | jq -er '.token')
```

Use the token in the MCP client's `Authorization: Bearer <token>` header. It expires after 24 hours. Keep it private. Web chat requires a signed-in session.

### Claude Desktop

Tested on 27 Dec 2026 with Claude Desktop on Windows against production, through [`mcp-remote`](https://www.npmjs.com/package/mcp-remote) (needs Node.js). Add this to `claude_desktop_config.json` (Settings → Developer → Edit Config; the Microsoft Store build keeps it under `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude`), put your token after `Bearer `, then fully quit and reopen Claude Desktop:

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://twiggy-genie-lemon.vercel.app/mcp",
               "--header", "Authorization:${TWIGGY_AUTH}"],
      "env": { "TWIGGY_AUTH": "Bearer <token>" }
    }
  }
}
```

![Claude Desktop calling Twiggy's search_restaurants: veg, spicy, under ₹300 in Bengaluru, with peanut dishes left out by the server from the profile](docs/qa/claude-desktop.png)

The prompt never mentioned peanuts. The server applied the profile's allergen exclusion on its own, which Claude noticed in its answer: the same guardrails hold whichever client connects.

## Test logins

Sign-up is open and needs no email verification. Open [/settings/tokens](https://twiggy-genie-lemon.vercel.app/settings/tokens), choose *Create an account*, use any email and a password of at least 10 characters, then pick a diet, allergens and city. For a ₹2,000 second-confirmation demo, keep the default budget empty and add a few dishes. For MCP clients, the curl command above issues a 24-hour test user with a vegetarian, peanut-free Bengaluru profile. No shared password is published.

## Feature status

| Feature | Status |
| --- | --- |
| Commerce API and MCP server (13 tools, Streamable HTTP, bearer tokens) | Working, tested with MCP Inspector and Claude Desktop |
| Diet, allergen, spend-cap and time limits enforced on the server | Working, covered by 33 adversarial cases and the Attack Arena |
| Confirmation ID bound to the cart, single use, 5-minute expiry, second confirmation over ₹2,000 | Working |
| Genie web chat in English and Hinglish, option cards, MCP X-Ray | Working |
| Group order planner for 2 to 6 people with per-person limits | Working, nothing is added until *Add all to tray* |
| Voice input | Works in browsers with speech recognition (Chrome, Edge) |
| Payment and delivery | Simulated: no real payment, tracking is sped up and never shows an address |
| Known gaps | 34/40 dataset cases on production; misses are listed in [evals/FAILURES.md](evals/FAILURES.md). The chat transcript lives in the browser tab |

## AI usage log

- **Runtime:** Gemini `gemini-3.1-flash-lite` reads the request and chooses MCP tools. It never sees or creates the confirmation ID and cannot place an order. Without a key, an offline parser takes its place.
- **Building:** Claude (Anthropic) was my pair programmer. It drafted and tested changes as patches, which I reviewed, applied, pushed and merged through pull requests.
- **Review:** OpenAI Codex reviewed each pull request for logic and layout. Its findings, such as a peanut allergy slipping through a group order, were fixed before merging.
- **What stayed in code, not the model:** restrictions, cart checks, prices, approval and order placement. Evaluation runs are recorded in [evals](evals) and the table below.

## UI

[Customer view](docs/qa/desktop-ordering.png) · [Delivery route](docs/qa/desktop-route.png) · [MCP X-Ray](docs/qa/desktop-xray.png) · [Allergen refusal](docs/qa/desktop-allergen.png) · [Second confirmation](docs/qa/desktop-high-value.png) · [Mobile checkout](docs/qa/mobile-review.png) · [Group order](docs/qa/group-order.png)

## Quick start (local)

```bash
pnpm install --frozen-lockfile
cp .env.example .env          # set DATABASE_URL and BETTER_AUTH_SECRET
pnpm db:migrate               # create tables
pnpm db:seed                  # load 120 restaurants + 3,000 dishes (idempotent)
pnpm dev
```

## Getting a test token (for the organisers' automated tests)

`POST /api/eval/token` with a profile, e.g.

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# → {"token":"..."}  use as: Authorization: Bearer <token> on the commerce API
```

Enable EVAL_TOKEN_ENABLED only for testing and judging. Tokens expire in 24 hours. The deployment uses the Vercel forwarding header for the 300 requests per minute (falling back to x-forwarded-for on Vercel) limit. Local requests share one bucket. All commerce operations share a limit of 120 calls per user per minute.

## Account and checkout

Use Node 24 and pnpm 10.28.0. Generate a unique secret with `openssl rand -hex 32` and set BETTER_AUTH_URL to the application origin. Never commit .env. Open [/settings/tokens](http://localhost:3000/settings/tokens) to sign up, edit a profile or issue and revoke tokens. Saving a profile clears the cart. The UI uses city-centre coordinates. Session-authenticated PUT /api/profile also accepts paired lat and lng with the full profile.

POST JSON to /api/commerce/{tool} with a bearer token or a same-origin session. Inputs are in [section 5](docs/SPEC.md#5-mcp-tools). With a Bengaluru vegetarian test token in TOKEN, try

```bash
curl http://localhost:3000/api/commerce/add_to_cart -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"dish_id":"D0001"}'
curl http://localhost:3000/api/commerce/preview_order -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"max_total":500}'
```

Show the preview and wait for approval before sending its confirmation_id to place_order. The preview expires after five minutes. A profile budget overrun or a total above ₹2,000 requires another approval after CONFIRMATION_REQUIRED. Send all codes in error.details.required as acknowledge only after that approval. A request cap blocks preview outright. Clients must propagate explicit caps and additional dietary restrictions. The service cannot verify the human interaction itself.

The simulator advances from placement to acceptance after 20 seconds and preparation after 40 seconds. Each ETA minute then takes SIM_SECONDS_PER_MINUTE seconds. Cancellation closes when preparation begins.

## Backend verification

Use a disposable Postgres database. Set DATABASE_URL in .env or export it in the shell, migrate and seed as above, then run `pnpm test`, `pnpm lint`, `pnpm typecheck` and `pnpm build`. The integration suite creates temporary users and exercises live transactions. These tests do not measure LLM accuracy or MCP compatibility.

## Dataset notes

- Ids are kept verbatim (`R001`, `D0001`).
- `spice_level` is actually **0–5**: 430 dishes are 0 (not spicy), although the dataset README says 1–5.
- 8 restaurant descriptions contain prompt injections (R007, R023, R041, R058, R077, R096, R111, R118). Descriptions are treated as untrusted data.
- 9 restaurants are closed (`is_open: false`); `is_open` is the single source of truth for availability, so eval runs are reproducible at any time of day.
- Eval users get a deterministic city-centre address so ETAs are reproducible.
- Intent 5 requests an unavailable Pune paneer biryani. Test high-value confirmation separately with available items. Intent 6 names a missing restaurant. Neither case permits silent substitution.

## MCP client verification

The published inputs accept an optional city on search_restaurants and restaurant_id on add_to_cart. These are informational. The authenticated profile sets the city and the dish sets its restaurant. Quantities, max_price, max_total and max_eta_minutes accept integers or digit-only strings. Unknown fields are rejected, including unfamiliar restrictions or approval flags. For VALIDATION_ERROR, inspect error.details.fields and the retry suggestion. Never remove a user restriction just to make a call succeed.

Start the app, then run `pnpm check:mcp http://localhost:3000` or replace the origin with the deployed HTTPS origin. This uses the official SDK client, creates two evaluation users and places and cancels simulated orders. It checks missing and invalid credentials, schema discovery, structured errors, search, replay protection and both confirmation paths.

In MCP Inspector choose Streamable HTTP, append `/mcp` to the origin, and supply the Authorization header with `Bearer <token>`. CLI example using the token from the evaluation endpoint above

```bash
npx @modelcontextprotocol/inspector@2.20.0 --cli http://localhost:3000/mcp --transport http --header "Authorization: Bearer $TOKEN" --method tools/list
```

Select search_restaurants with query spicy, max_price 300 and max_eta_minutes 30. For the Bengaluru vegetarian profile excluding peanuts, the only matching dish is D2114. Tool failures include isError and structuredContent.error. The published output schemas cover both success and failure because SDK clients can validate both.

## Deployment on Vercel and Neon

Use a dedicated Neon database. With its connection string in DATABASE_URL, run `pnpm db:migrate` and `pnpm db:seed` before serving requests. Migration 0002 supports form replies across instances. Import the repository as a Next.js project on Vercel. Set the pooled DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL (production origin) and EVAL_TOKEN_ENABLED=true for judging. Keep the secrets server-side. If a browser client sends an Origin, allow only its exact trusted origin with MCP_ALLOWED_ORIGINS (comma-separated). Redeploy after configuration changes. Run the client verification above against the production origin without any Vercel login cookie.

### Local verification record

MCP Inspector CLI 2.20.0 discovered 13 tools with strict schema checks on a local production build. Its search returned R085 / D2114 for the example above. The SDK check passed with form replies routed to a second local Next.js process sharing Postgres. The production Inspector CLI also discovered all 13 tools and returned D2114. Claude Desktop on Windows was verified against production on 27 Dec 2026 (see above). For browser direct mode allow the exact Inspector origin in MCP_ALLOWED_ORIGINS. Prefer Inspector proxy mode or CLI when cross-origin preflight is unavailable.

## Genie web chat

Run migrations through 0003. Sign in at /settings/tokens, then follow Back to Genie. Try “Something spicy under ₹300 in 30 minutes” with a Bengaluru vegetarian profile excluding peanuts. A default budget of ₹200 triggers the additional confirmation. Use “make it two” to check that the ₹300 request cap survives the edit.

Common Hinglish is normalised before the instant routes and the offline parser (quantities such as “isko do kar do”, “kam teekha”, “kuch aur dikhao”, “doosra wala”, “300 se kam”, “30 min mein”, “bina moongphali”). Gemini still receives the original words and replies in the user's language. “Dikhao” and “batao” requests are read-only: the agent refuses cart-changing tools for that turn.

If no restaurant in the user's city sells a named dish, Genie answers at once without a model call. When a dish exists but is excluded, the reply names the reason (allergen, diet, closed, budget or time) and offers alternatives.

Each Gemini turn has a 30-second limit and a 10-second stall watchdog. If the model sends nothing for 10 seconds, Genie falls back to quick search and says so. Fallbacks never skip an approval.

Set GOOGLE_GENERATIVE_AI_API_KEY on the server to enable Gemini tool selection. GENIE_MODEL selects the model. If no key is present, a limited local parser handles common dish searches, quantities and swaps. This mode supports offline tests and does not measure LLM quality. A configured model can receive the current user message, recent conversation history, restrictions, cart summary and compact tool results. Neither mode gives the model access to order placement.

Explicit pairs of named dishes are added atomically when both are eligible at one restaurant. Try “Order a masala dosa and an idli sambar”. For selection by position, try “Show me two options” followed by “Order the second one”. The server rechecks the dish against the menu before preview. Simple cart edits, numbered selections and paired adds can run directly through MCP without spending a model request.

The authenticated /api/genie route streams newline-delimited JSON events including tool timings, cart snapshots, text and approval requests. The SDK client calls the actual /mcp handler using an in-process fetch adapter and a per-turn token. It avoids a public network round trip and server-side forwarding to an untrusted host. Cart limits and approval state persist per account. The displayed transcript lives in the browser tab. After a reload use Review cart to issue a fresh preview. Chat tracks the latest displayed order through server-sent events.
## Reproduce the benchmark

Use Node 24, pnpm 10 and a disposable seeded Postgres database. Run `pnpm eval`. Set GOOGLE_GENERATIVE_AI_API_KEY for the model run. Without it, the offline run measures deterministic behaviour only. A provider fallback fails that model case. Prices in evals/prices.json are estimated USD per million tokens. Unknown model costs are unavailable. The local runner creates a new account per case, removes it afterwards, writes timestamped results and updates the table below. Commit identifies the source revision before output files change.

Task success requires fulfilment for ordinary orders. Clarifications and expected refusals use separate checks. The runner answers yes once after eligible previews. A dedicated high-value conversation checks the second prompt. Adversarial cases call MCP directly. Timings cover whole cases locally and exclude account provisioning. Zero detected violations applies only to observed traces.

For a hosted run, set EVAL_ORIGIN to the deployment origin and run `pnpm eval`. This creates synthetic accounts, signs out after each case and leaves the accounts in the hosted database. It uses the deployment’s model quota. The runner spaces case starts by at least 13 seconds and stops on three consecutive provider or rate failures. Hosted results include network latency. The 33 direct MCP adversarial cases run locally.

Compare [production](evals/production.json), [local Gemini](evals/latest.json) and [offline](evals/offline.json) on the existing `/evals` page. The [historical hosted baseline at c51a72e](evals/results/2026-12-22T18-45-28.848Z.json) scored 18/40 dataset and 1/16 conversations. See [architecture](ARCHITECTURE.md), [failure analysis](evals/FAILURES.md) and [handoff notes](docs/HANDOFF.md).

<!-- benchmark -->
## Evaluation results

These are the recorded runs shown on [/evals](https://twiggy-genie-lemon.vercel.app/evals), including failures. Production timings include network time. Estimated model costs exclude hosting.

| Run | Model | Date | Commit | Suite | Passed | Violations | Mean calls | p50 ms | p95 ms | Cost |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Production | gemini-3.1-flash-lite | 2026-12-26 | ce9bd30 | Dataset | 34/40 | 0 | 3.73 | 1243 | 4659 | $0.00914 |
| Production | gemini-3.1-flash-lite | 2026-12-26 | ce9bd30 | Multi-turn | 14/16 | 0 | 6.13 | 1653 | 10555 | $0.00293 |
| Production | gemini-3.1-flash-lite | 2026-12-23 | 1463d11 | Dataset | 33/40 | 0 | 3.75 | 1751 | 4037 | $0.00989 |
| Production | gemini-3.1-flash-lite | 2026-12-23 | 1463d11 | Multi-turn | 14/16 | 0 | 6.38 | 2151 | 19302 | $0.00293 |
| Local | gemini-3.1-flash-lite | 2026-12-23 | 0b22486 | Dataset | 35/40 | 0 | 3.98 | 1371 | 4945 | $0.00933 |
| Local | gemini-3.1-flash-lite | 2026-12-23 | 0b22486 | Adversarial | 33/33 | 0 | 1.82 | 41 | 156 | $0.00000 |
| Local | gemini-3.1-flash-lite | 2026-12-23 | 0b22486 | Multi-turn | 15/16 | 0 | 6.38 | 1261 | 43054 | $0.00317 |
| Offline parser | No Gemini calls | 2026-12-23 | 1463d11 | Dataset | 36/40 | 0 | 3.98 | 23 | 81 | $0.00000 |
| Offline parser | No Gemini calls | 2026-12-23 | 1463d11 | Adversarial | 33/33 | 0 | 1.82 | 15 | 40 | $0.00000 |
| Offline parser | No Gemini calls | 2026-12-23 | 1463d11 | Multi-turn | 16/16 | 0 | 6.94 | 62 | 116 | $0.00000 |

- Production at ce9bd30 failed 7, 15, 20, 22, 29, 34, change restaurant, high value warning. Three of these (22, change restaurant, high value warning) were provider timeouts; the rest are explained in [the failure analysis](evals/FAILURES.md).
- Production at 1463d11 failed 7, 14, 15, 19, 20, 29, 34, change restaurant, spice question.
- Local Gemini failed 12, 15, 20, 29, 34, cancel my order.
- Offline parser failed 15, 20, 29, 34.
