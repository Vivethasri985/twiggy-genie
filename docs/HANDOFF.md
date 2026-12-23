# Twiggy Genie handoff

Start with AGENTS.md, docs/SPEC.md and ARCHITECTURE.md. Use Node 24 and pnpm 10.28.0. Install with `pnpm install --frozen-lockfile`. Set up an ignored .env from .env.example with disposable local Postgres. Run pnpm db:migrate, pnpm db:seed, pnpm typecheck, pnpm lint, pnpm test and pnpm build. Keep credentials out of chat and Git.

Production runs at https://twiggy-genie-lemon.vercel.app with Vercel sin1 and Neon Singapore. Pushes to main trigger deployment. The model loop in src/lib/genie/agent.ts runs up to six steps with ten prior turns. Preserve the server-only checkout gate in turn.ts and the separate high-value approval.

## December 23 MCP and timeout changes

The tested production revision is 1463d11. Its [hosted report](../evals/production.json) shows 33/40 dataset cases and 14/16 conversations with zero detected violations. All 56 cases ran. Case 12 and cancellation passed in targeted and full checks. See [failure analysis](../evals/FAILURES.md) for three opening-turn timeouts, two unexplained empty searches and four catalogue gaps.

The official SDK smoke test passed against local and hosted builds, including tool discovery, redundant metadata, numeric strings, strict error responses, form approval and the two-stage acknowledgement. Use `pnpm check:mcp` with the origin to repeat it. The check creates synthetic accounts and places and cancels simulated orders.

Gemini now has 18 seconds for the entire model loop. Preserve the attempted-write flag even when the response is missing. A timeout after a write must not replay mutations. Keep the deterministic handlers before the model, and keep the separate approval key for high-value orders.

Use evals/production.json for deployed results, evals/latest.json for local Gemini, and evals/offline.json for the keyless suite. Each report identifies the tested revision. The complete local suites include direct MCP adversarial cases. Avoid concurrent hosted suites and preserve the 13-second signup spacing.

## Earlier local agent verification

At 0b22486 the complete live Gemini run against local Postgres passed 35/40 dataset cases, 33/33 adversarial cases and 15/16 conversations. The offline comparison passed 36/40, 33/33 and 16/16. No violations were detected. See evals/FAILURES.md for the two live timeouts and four availability gaps.

The dispatcher handles simple paired orders, numbered choices, cart spice questions and common edits without another model request. Search outcomes are recorded by turn separately from the scorer's call list. Keep future provider failures in the scores. Verify the deployed behaviour before the walkthrough.

## Historical baseline

The [archived c51a72e hosted run](../evals/results/2026-12-22T18-45-28.848Z.json) scored 18/40 dataset and 1/16 multi-turn. Seven provider fallbacks alone did not explain the gap. The earlier 18-27 result was dominated by sign-up throttling.

## Walkthrough tasks

Verify voice controls and the MCP playground in a browser. Claude Desktop recording with a high-value order remains outstanding. Avoid recording tokens, addresses or personal information.
