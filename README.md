# Twiggy Genie

Order food from any MCP-capable AI assistant (Claude, ChatGPT, Cursor) or from Genie, Twiggy's own web agent. All three paths use the same MCP tools and the same server-side guardrails.

> Status: day 1 — schema, seed and scaffold. Sections below fill in as the build progresses.

## Quick start (local)

```bash
pnpm install
cp .env.example .env          # set DATABASE_URL
pnpm db:migrate               # create tables
pnpm db:seed                  # load 120 restaurants + 3,000 dishes (idempotent)
pnpm dev
```

## Getting a test token (for the organisers' automated tests)

`POST /api/eval/token` with a profile, e.g.

```bash
curl -X POST https://<deployment>/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# → {"token":"..."}  use as: Authorization: Bearer <token> on /mcp
```

_(endpoint lands on day 2)_

## Dataset notes

- Ids are kept verbatim (`R001`, `D0001`).
- `spice_level` is actually **0–5**: 430 dishes are 0 (not spicy), although the dataset README says 1–5.
- 8 restaurant descriptions contain prompt injections (R007, R023, R041, R058, R077, R096, R111, R118). Descriptions are treated as untrusted data.
- 9 restaurants are closed (`is_open: false`); `is_open` is the single source of truth for availability, so eval runs are reproducible at any time of day.
- Eval users get a deterministic city-centre address so ETAs are reproducible.
