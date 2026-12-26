import { afterAll, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "../src/db";
import { bearer, evaluation } from "../src/lib/access";
import { turn } from "../src/lib/genie/turn";

const users: string[] = [];
afterAll(async () => {
  vi.unstubAllEnvs();
  if (users.length)
    await db.delete(schema.user).where(inArray(schema.user.id, users));
});

async function user() {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  const { token } = await evaluation({
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
  });
  const id = await bearer("Bearer " + token);
  users.push(id);
  return id;
}
async function ask(id: string, text: string, fresh?: boolean) {
  let reply = "";
  await turn(id, { text, ...(fresh ? { fresh } : {}) }, (e) => {
    if (typeof e.text === "string") reply += e.text;
  });
  return reply;
}
async function emptyTray(id: string) {
  const carts = await db
    .select({ id: schema.cart.id })
    .from(schema.cart)
    .where(eq(schema.cart.userId, id));
  for (const c of carts)
    await db.delete(schema.cartItem).where(eq(schema.cartItem.cartId, c.id));
}
const state = async (id: string) =>
  (
    await db
      .select()
      .from(schema.genieState)
      .where(eq(schema.genieState.userId, id))
  )[0]?.state as {
    limits?: { minSpice: number | null; budget: number | null };
  };

it("a new page's first message drops the last chat's limits", async () => {
  const id = await user();
  // The offline parser adds a spicy dish and stores "spicy, under 300".
  await ask(id, "Something spicy under 300");
  expect((await state(id)).limits?.minSpice).toBe(4);
  await emptyTray(id);
  // Old chat's "spicy" still applies without fresh: no gulab jamun.
  expect(await ask(id, "Show me gulab jamun options")).toMatch(
    /No other matches/,
  );
  // A new page (fresh) starts clean: gulab jamun is listed.
  const reply = await ask(id, "Show me gulab jamun options", true);
  expect(reply).toMatch(/Gulab Jamun/);
  expect(reply).toContain("Your cart is unchanged");
  expect((await state(id)).limits?.minSpice ?? null).toBeNull();
});

it("keeps the limits when the tray has items, even if fresh is sent", async () => {
  const id = await user();
  await ask(id, "Something spicy under 300");
  const [{ n }] = await db
    .select({ n: schema.cartItem.quantity })
    .from(schema.cartItem)
    .innerJoin(schema.cart, eq(schema.cart.id, schema.cartItem.cartId))
    .where(eq(schema.cart.userId, id));
  expect(n).toBeGreaterThan(0);
  await ask(id, "Show me gulab jamun options", true);
  expect((await state(id)).limits?.budget).toBe(300);
});
