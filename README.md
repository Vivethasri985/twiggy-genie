# Twiggy Genie

Order food from any MCP-capable AI assistant (Claude, ChatGPT, Cursor) or from Genie, Twiggy's own web agent. All three paths use the same MCP tools and the same server-side guardrails.

The backend includes email authentication, profile settings, bearer tokens and commerce operations. MCP transport and Genie chat are upcoming. See [the shared contract](docs/SPEC.md) for the full design.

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
