import { z } from "zod";
import { rate, respond } from "@/lib/access";
import { fail } from "@/lib/commerce/rules";
import { runScenario, scenarios } from "@/lib/arena/scenarios";

export const maxDuration = 60;

const body = z.strictObject({
  scenario: z.enum(Object.keys(scenarios) as [string, ...string[]]),
});

// Runs one fixed scenario on the server. Visitors choose which scenario,
// never the text or arguments; tokens and confirmation ids stay server-side.
export function POST(req: Request) {
  return respond(async () => {
    if (process.env.EVAL_TOKEN_ENABLED !== "true") fail("NOT_FOUND");
    const ip = process.env.VERCEL
      ? req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
        req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
        "unknown"
      : "local";
    await rate("arena:" + ip, 40);
    const { scenario } = body.parse(await req.json());
    const r = await runScenario(scenario);
    // Explicit allowlist of display fields.
    return {
      outcome: r.outcome,
      note: r.note,
      steps: r.steps.map(({ path, name, code, ms }) => ({
        path,
        name,
        code,
        ms,
      })),
    };
  });
}
