import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import { db, schema } from "../src/db";
import { evaluation, bearer } from "../src/lib/access";
import { turn, request } from "../src/lib/genie/turn";
import { GenieEvent, safeArgs, tracking } from "../src/lib/genie/events";
const users: string[] = [];
beforeAll(() => {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.delete(schema.user).where(inArray(schema.user.id, users));
});
async function chat() {
  const { token } = await evaluation({
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
  });
  const id = await bearer("Bearer " + token);
  users.push(id);
  return async (text: string, options: object = {}) => {
    const events: GenieEvent[] = [];
    await turn(id, request.parse({ text, ...options }), (e) =>
      events.push(GenieEvent.parse(e)),
    );
    expect(
      events
        .flatMap((e) => ("traceStart" in e ? [e.traceStart.id] : []))
        .sort(),
    ).toEqual(events.flatMap((e) => ("trace" in e ? [e.trace.id] : [])).sort());
    return events;
  };
}
const prompt = "Something spicy under 300 in 30 minutes";
it("proves reasons from the matching catalogue dish", async () => {
  const events = await (await chat())(prompt);
  const pick = events.find((e) => "dishes" in e)?.dishes;
  expect(pick?.items[0]).toMatchObject({
    id: "D2114",
    reasons: expect.arrayContaining([
      { kind: "allergen_not_listed", allergen: "peanut" },
      { kind: "under_budget", amount: 28 },
      { kind: "under_time", minutes: 5 },
    ]),
  });
});
it("reports a real peanut refusal without changing the tray", async () => {
  const send = await chat();
  await send(prompt);
  const events = await send("Add a lemon rice too");
  expect(
    events.flatMap((e) =>
      "trace" in e && e.trace.outcome === "blocked" ? [e.trace.detail] : [],
    ),
  ).toEqual([
    { dish_id: "D2103", dish_name: "Lemon Rice", allergens: ["peanut"] },
  ]);
});
it("separates approval and tracking from trace data", async () => {
  const send = await chat();
  const first = await send(prompt);
  const approval = first.find((e) => "approval" in e)?.approval;
  expect(approval).toBeTruthy();
  const events = await send("yes", { approval });
  const all = JSON.stringify(
    [...first, ...events].filter((e) => !("approval" in e)),
  );
  expect(all).not.toContain(approval);
  expect(all).not.toMatch(/confirmation_id|cnf_|acknowledge|tg_/);
  const order = events.find((e) => "order" in e)?.order;
  expect(tracking.parse(order)).not.toHaveProperty("delivery_address");
  expect(
    safeArgs({
      token: "test",
      query: "private",
      address: "secret",
      acknowledge: [],
      dish_id: "D1234",
    }),
  ).toEqual({ dish_id: "D1234" });
});
it("clears only specified chat preferences", async () => {
  const send = await chat();
  const first = await send(prompt);
  expect(first.at(-1)).toMatchObject({ limits: { budget: 300, minutes: 30 } });
  expect(
    (await send("Remove timing", { clear: ["minutes"] })).at(-1),
  ).toMatchObject({
    limits: { budget: 300, minutes: null, avoid: ["peanut"] },
  });
  for (const k of ["avoid", "diet"])
    expect(request.safeParse({ text: "remove", clear: [k] }).success).toBe(
      false,
    );
});
it("leaves the old reader's event keys usable", async () => {
  const events = await (await chat())(prompt);
  expect(
    events.flatMap((e) =>
      Object.keys(e).filter((k) =>
        ["text", "approval", "cart", "trace", "order"].includes(k),
      ),
    ),
  ).toMatchInlineSnapshot(`
  [
    "trace",
    "cart",
    "trace",
    "trace",
    "cart",
    "text",
    "trace",
    "text",
    "approval",
    "text",
  ]
`);
});

import { errorOutcome } from "../src/lib/genie/events";
it("separates checkout decisions from safety blocks", () => {
  expect(errorOutcome("CONFIRMATION_REQUIRED")).toBe("awaiting");
  expect(errorOutcome("CONFIRMATION_DECLINED")).toBe("neutral");
  expect(errorOutcome("ALLERGEN_CONFLICT")).toBe("blocked");
});

it("omits empty or fully filtered trace arrays", () => {
  expect(safeArgs({ avoid_allergens: [] })).toEqual({});
  expect(safeArgs({ avoid_allergens: ["unknown"] })).toEqual({});
});
