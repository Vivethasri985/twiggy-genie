import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "../src/db";
import { bearer, evaluation } from "../src/lib/access";
import { turn } from "../src/lib/genie/turn";
import { localIntent } from "../src/lib/genie/intent";

const users: string[] = [];
beforeAll(() => {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  if (users.length)
    await db.delete(schema.user).where(inArray(schema.user.id, users));
});
async function chat(budget = 500) {
  const { token } = await evaluation({
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
    budget,
  });
  const id = await bearer("Bearer " + token);
  users.push(id);
  async function send(text: string, approval?: string, extra = false) {
    let key: string | undefined;
    let message = "";
    const calls: string[] = [];
    await turn(id, { text, approval, extra }, (e) => {
      if (typeof e.approval === "string") key = e.approval;
      if (typeof e.text === "string") message += e.text;
      if (e.trace) calls.push((e.trace as { name: string }).name);
    });
    return { key, message, calls };
  }
  return { send, id };
}
const prompt =
  "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian";
it("keeps user restrictions separate from free text", () => {
  expect(localIntent(prompt)).toMatchObject({
    query: "",
    minutes: 30,
    budget: 300,
    diet: "veg",
    avoid: ["peanut"],
    minSpice: 4,
  });
  expect(localIntent("make it two")).toMatchObject({
    action: "quantity",
    quantity: 2,
  });
});
it("clarifies vague requests and empty edits without changing the cart", async () => {
  const { send } = await chat();
  for (const input of ["something nice", "make it two"]) {
    const result = await send(input);
    expect(result.calls).toEqual(["view_cart"]);
    expect(result.message).toMatch(/\?$/);
  }
});
it("keeps a hard cap and discards a stale approval", async () => {
  const { send } = await chat();
  const a = await send(prompt);
  expect(a.message).toContain("₹272");
  expect(a.key).toBeTruthy();
  const b = await send("make it two");
  expect(b.message).toContain("₹544");
  expect(b.calls).toEqual(["view_cart"]);
  expect((await send("yes", a.key)).calls).not.toContain("place_order");
});
it("requires a new extra approval and consumes it once", async () => {
  const { send, id } = await chat(200);
  const a = await send(prompt);
  const b = await send("yes", a.key);
  expect(b.key).toBeTruthy();
  expect(b.key).not.toBe(a.key);
  expect(
    await db.select().from(schema.order).where(eq(schema.order.userId, id)),
  ).toHaveLength(0);
  expect((await send("yes", b.key, true)).message).toContain("Order placed");
  expect((await send("yes", b.key, true)).calls).not.toContain("place_order");
  expect(
    await db
      .select()
      .from(schema.apiToken)
      .where(eq(schema.apiToken.userId, id)),
  ).toHaveLength(1);
});
it("changes quantity without a spending cap and stops on no", async () => {
  const { send } = await chat();
  await send("order a masala dosa");
  const edit = await send("make it two");
  expect(edit.calls).toContain("update_cart_item");
  expect(edit.message).toContain("2 ×");
  await send("no", edit.key);
  expect((await send("yes", edit.key)).calls).not.toContain("place_order");
});
it("normalizes constraints that Gemini may repeat in a menu query", () => {
  expect(localIntent("vegetarian spicy no peanut").query).toBe("");
  expect(localIntent("light jain lunch").query).toBe("");
  expect(localIntent("kuch teekha chahiye 200 ke andar")).toMatchObject({
    minSpice: 4,
    budget: 200,
  });
});
it("recognizes conversational approvals but still requires a current key", async () => {
  const { send } = await chat();
  expect((await send("sure, go ahead")).calls).not.toContain("place_order");
  const p = await send(prompt);
  expect((await send("sure, go ahead", p.key)).calls).toContain("place_order");
  expect((await send("where's my food?")).calls).toContain("track_order");
  expect((await send("actually cancel it")).calls).toContain("cancel_order");
});
