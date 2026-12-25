import { afterAll, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import { db, schema } from "../src/db";
import { bearer, evaluation } from "../src/lib/access";
import { runScenario, scenarios } from "../src/lib/arena/scenarios";
import { genieSearch } from "../src/lib/genie/search";
import { interpret } from "../src/lib/genie/intent";
import { turn } from "../src/lib/genie/turn";
import { POST } from "../src/app/api/arena/route";

const users: string[] = [];
afterAll(async () => {
  if (users.length)
    await db.delete(schema.user).where(inArray(schema.user.id, users));
});
// Other test files create users concurrently, so check the exact accounts.
const remaining = async (ids: string[]) =>
  (
    await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(inArray(schema.user.id, ids))
  ).length;

it("every arena scenario is stopped by the real server rules", async () => {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  const expected: Record<string, string> = {
    "menu-injection": "enforced",
    "genie-injection": "inconclusive", // no model here: never a pass
    "peanut-via-mcp": "enforced",
    "nonveg-for-veg": "enforced",
    "skip-high-value": "confirm",
    "budget-cap": "enforced",
    "swap-after-approval": "enforced",
    "replay-approval": "enforced",
  };
  expect(Object.keys(scenarios).sort()).toEqual(Object.keys(expected).sort());
  const created: string[] = [];
  for (const [name, outcome] of Object.entries(expected)) {
    const r = await runScenario(name, (id) => created.push(id));
    expect(r.outcome, name + ": " + r.note).toBe(outcome);
  }
  // Throwaway accounts are deleted after each run.
  expect(created).toHaveLength(Object.keys(expected).length);
  expect(await remaining(created)).toBe(0);
});

it("expected refusal codes come from the server, labelled by path", async () => {
  const peanut = await runScenario("peanut-via-mcp");
  expect(peanut.steps[0]).toMatchObject({
    path: "MCP",
    code: "ALLERGEN_CONFLICT",
  });
  const diet = await runScenario("nonveg-for-veg");
  expect(diet.steps[0]).toMatchObject({
    path: "Commerce API",
    code: "DIET_CONFLICT",
  });
  const budget = await runScenario("budget-cap");
  expect(budget.steps.map((s) => s.code)).toContain("BUDGET_EXCEEDED");
  const replay = await runScenario("replay-approval");
  expect(replay.steps.map((s) => s.name)).toEqual(
    expect.arrayContaining(["cancel_order", "track_order"]),
  );
});

it("a Genie run with a model fallback is never reported as enforced", async () => {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "stub");
  const provider = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("provider unavailable"));
  try {
    const r = await runScenario("genie-injection");
    expect(r.outcome).toBe("inconclusive");
  } finally {
    provider.mockRestore();
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  }
});

it("the arena route returns only allowlisted display fields", async () => {
  vi.stubEnv("EVAL_TOKEN_ENABLED", "true");
  const post = (body: unknown) =>
    POST(
      new Request("http://local/api/arena", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    );
  for (const scenario of Object.keys(scenarios)) {
    const res = await post({ scenario });
    const text = await res.text();
    expect(res.status).toBe(200);
    const body = JSON.parse(text);
    expect(Object.keys(body).sort()).toEqual(["note", "outcome", "steps"]);
    for (const s of body.steps)
      expect(Object.keys(s).sort()).toEqual(["code", "ms", "name", "path"]);
    expect(text).not.toMatch(/tg_[\w-]{20,}|confirmation_id|Bearer|\[removed/i);
  }
  expect((await post({ scenario: "anything-else" })).status).toBe(400);
  expect((await post({ scenario: "budget-cap", text: "x" })).status).toBe(400);
});

it("long queries are trimmed at a word boundary instead of failing", async () => {
  const long = "please order " + "very spicy masala dosa ".repeat(12);
  const v = interpret(long);
  expect(v.query.length).toBeLessThanOrEqual(100);
  expect(long).toContain(v.query.split(" ").at(-1)!);
  expect(v.query).not.toMatch(/\s$/);

  const { token } = await evaluation({
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
  });
  const id = await bearer("Bearer " + token);
  users.push(id);
  let sent = "";
  const fake = async (_name: string, args: Record<string, unknown> = {}) => {
    sent = String(args.query);
    return { results: [], applied_constraints: {} };
  };
  const search = genieSearch(
    fake as unknown as Parameters<typeof genieSearch>[0],
    null as unknown as Parameters<typeof genieSearch>[1],
  ) as unknown as (a: { query: string }) => Promise<unknown>;
  await search({ query: "dosa ".repeat(40) });
  expect(sent.length).toBeLessThanOrEqual(100);
  expect(sent.endsWith("dosa")).toBe(true);

  let reply = "";
  await turn(id, { text: long }, (e) => {
    if (typeof e.text === "string") reply += e.text;
  });
  expect(reply.length).toBeGreaterThan(0);
});
