# Twiggy Genie handoff

Start with AGENTS.md, docs/SPEC.md and ARCHITECTURE.md. Use Node 24 and pnpm 10.28.0. Install with `pnpm install --frozen-lockfile`. Set up an ignored .env from .env.example with disposable local Postgres. Run pnpm db:migrate, pnpm db:seed, pnpm typecheck, pnpm lint, pnpm test and pnpm build. Keep credentials out of chat and Git.

Production runs at https://twiggy-genie-lemon.vercel.app with Vercel sin1 and Neon Singapore. Pushes to main trigger deployment. The model loop in src/lib/genie/agent.ts runs up to six steps with ten prior turns. Preserve the server-only checkout gate in turn.ts and the separate high-value approval.

## December 23 agent verification

At 0b22486 the complete live Gemini run against local Postgres passed 35/40 dataset cases, 33/33 adversarial cases and 15/16 conversations. The offline comparison passed 36/40, 33/33 and 16/16. No violations were detected. See evals/FAILURES.md for the two live timeouts and four availability gaps. The hosted baseline below predates these changes. A fresh hosted benchmark would use the deployment's quota and create synthetic accounts.

The dispatcher handles simple paired orders, numbered choices, cart spice questions and common edits without another model request. Search outcomes are recorded by turn separately from the scorer's call list. Keep future provider failures in the scores. Verify the deployed behaviour before the walkthrough.

## Historical baseline

Inspect evals/production.json from c51a72e alongside evals/latest.json. Hosted scored 18/40 dataset and 1/16 multi-turn. Seven provider fallbacks alone cannot explain the gap. Failed traces often end at search or menu. Check availability, tool selection, default tool arguments, timeouts, and scorer assumptions using small targeted tests before a full rerun. The harness resets the calls list for some follow-ups. Preserve failures and measure again. The earlier 18-27 result was dominated by sign-up throttling.

The expanded offline run passed 36/40 dataset, 33/33 adversarial and 13/16 conversations. Four availability gaps are documented in evals/FAILURES.md. Check the two-dish, ordinal selection and spice question cases. Verify voice controls and the MCP playground in a browser. Claude Desktop recording with a high-value order remains outstanding. Avoid recording tokens, addresses or personal information.
