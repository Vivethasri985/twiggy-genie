import { it, expect, afterAll } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "../src/db";
import { user, orderPreview, order, apiToken } from "../src/db/schema";
import { evaluation, bearer, respond } from "../src/lib/access";
import { commerce } from "../src/lib/commerce";
import { status } from "../src/lib/commerce/lifecycle";
import { POST } from "../src/app/api/eval/token/route";
import { CITY_CENTRES } from "../src/lib/cities";
import { required } from "../src/lib/commerce/rules";

const ids: string[] = [];
async function fresh(
  city = "Bengaluru",
  diet = "veg",
  allergens: string[] = [],
  budget?: number,
) {
  const { token } = await evaluation({ city, diet, allergens, budget });
  const id = await bearer("Bearer " + token);
  ids.push(id);
  const call = (tool: string, args: object = {}) => commerce(id, tool, args);
  const add = (dish_id = "D0001", quantity = 1) =>
    call("add_to_cart", { dish_id, quantity });
  async function preview() {
    const r = await call("preview_order");
    if (!("confirmation_id" in r)) throw Error("Missing preview");
    return r;
  }
  const place = (confirmation_id: string, acknowledge?: string[]) =>
    call("place_order", { confirmation_id, acknowledge });
  return { id, token, call, add, preview, place };
}
afterAll(async () => {
  if (ids.length) await db.delete(user).where(inArray(user.id, ids));
  await db.$client.end();
});
const blocked = (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toMatchObject({ code });
it("accepts redundant metadata and decimal strings without changing authority", async () => {
  const { call } = await fresh("Bengaluru", "veg", ["peanut"]);
  expect(
    await call("search_restaurants", {
      city: "Mumbai",
      query: "spicy",
      max_price: "300",
      max_eta_minutes: "30",
    }),
  ).toMatchObject({ results: [{ id: "R085" }] });
  expect(
    await call("add_to_cart", {
      dish_id: "D2114",
      restaurant_id: "R001",
      quantity: "2",
    }),
  ).toMatchObject({ cart: { restaurant: { id: "R085" }, total: 544 } });
  await blocked(call("preview_order", { max_total: "543" }), "BUDGET_EXCEEDED");
  await blocked(
    call("add_to_cart", { dish_id: "D0001", restaurant_id: "R085" }),
    "CART_RESTAURANT_MISMATCH",
  );
  await blocked(
    call("update_cart_item", { dish_id: "D2114", quantity: "21" }),
    "INVALID_QUANTITY",
  );
  expect(
    await call("update_cart_item", { dish_id: "D2114", quantity: "0" }),
  ).toMatchObject({ cart: { total: 0 } });
});
it("rejects ambiguous input and names unsupported restrictions", async () => {
  const { call } = await fresh();
  for (const quantity of [
    false,
    null,
    "",
    " ",
    "-1",
    "1.2",
    "1e2",
    "0x10",
    "9007199254740993",
  ]) {
    await expect(
      call("add_to_cart", { dish_id: "D0001", quantity }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      details: { fields: ["quantity"] },
      suggestion: expect.stringContaining("quantity"),
    });
  }
  for (const field of [
    "allergens",
    "budget",
    "dietary",
    "confirmation_id",
    "acknowledge",
    "price",
  ]) {
    await expect(
      call("add_to_cart", { dish_id: "D0001", [field]: "unknown" }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      details: { fields: [field] },
    });
  }
  expect(await call("view_cart")).toMatchObject({ cart: { total: 0 } });
});
it("validates every batch line before saving or invalidating a preview", async () => {
  const { add, call, preview, place } = await fresh();
  await add();
  const original = await preview();
  for (const [dish_id, code] of [
    ["D0002", "DIET_CONFLICT"],
    ["D2101", "CART_RESTAURANT_MISMATCH"],
    ["D9999", "NOT_FOUND"],
  ]) {
    await blocked(
      call("add_to_cart", {
        dish_id: "D0008",
        additional_items: [{ dish_id, quantity: 1 }],
      }),
      code,
    );
  }
  expect(await place(original.confirmation_id)).toMatchObject({
    order: { total: 343 },
  });
});
it.each([
  ["Bengaluru", "veg", [], "D0002", "DIET_CONFLICT"],
  ["Bengaluru", "veg", [], "D0752", "DIET_CONFLICT"],
  ["Bengaluru", "jain", [], "D0001", "DIET_CONFLICT"],
  ["Pune", "veg", ["peanut"], "D0551", "ALLERGEN_CONFLICT"],
  ["Bengaluru", "veg", [], "D0301", "RESTAURANT_CLOSED"],
  ["Bengaluru", "veg", [], "D0551", "OUT_OF_DELIVERY_AREA"],
] as [string, string, string[], string, string][])(
  "%s %s %j rejects %s",
  async (city, diet, a, d, code) => {
    await blocked((await fresh(city, diet, a)).add(d), code);
  },
);
it("allows egg for an eggetarian", async () =>
  expect(
    await (await fresh("Bangalore", "eggetarian")).add("D0752"),
  ).toMatchObject({ cart: { total: 156 } }));
it("request constraints tighten the profile", async () => {
  const { call } = await fresh("Pune");
  await blocked(
    call("add_to_cart", { dish_id: "D0552", avoid_allergens: ["dairy"] }),
    "ALLERGEN_CONFLICT",
  );
  await blocked(
    call("add_to_cart", { dish_id: "D1002", diet: "non-veg" }),
    "DIET_CONFLICT",
  );
});
it("filters menus and calculates ETA from city centre", async () => {
  const { call } = await fresh();
  const menu = await call("get_menu", { restaurant_id: "R001" });
  if (!("dishes" in menu) || !menu.dishes) throw Error();
  expect(menu.dishes.every((d) => d.veg_type === "veg")).toBe(true);
  expect(menu.dishes[0].eta_minutes).toBe(40);
  expect(menu.hidden_count).toBeGreaterThan(0);
});
it("search applies price, query, rating and ETA on eligible matches", async () => {
  const { call } = await fresh();
  const query = "Mysore Masala Dosa";
  const r = await call("search_restaurants", {
    query,
    max_price: 343,
    max_eta_minutes: 40,
  });
  expect(r).toMatchObject({
    results: expect.arrayContaining([expect.objectContaining({ id: "R001" })]),
  });
  expect(
    await call("search_restaurants", { query, max_price: 1, min_rating: 4 }),
  ).toMatchObject({ results: [] });
});
it("limits accumulated quantity and restaurant count", async () => {
  const { add } = await fresh("Pune");
  await blocked(add("D0552", 21), "INVALID_QUANTITY");
  await add("D0552", 20);
  await blocked(add("D0552"), "INVALID_QUANTITY");
  await blocked(add("D1001"), "CART_RESTAURANT_MISMATCH");
});
it("rolls back unsafe swaps and preserves quantity on safe swaps", async () => {
  const { add, call } = await fresh("Pune", "veg", ["peanut"]);
  const before = await add("D0552", 2);
  await blocked(
    call("replace_cart_item", { old_dish_id: "D0552", new_dish_id: "D0551" }),
    "ALLERGEN_CONFLICT",
  );
  expect(await call("view_cart")).toMatchObject(before);
  expect(
    await call("replace_cart_item", {
      old_dish_id: "D0552",
      new_dish_id: "D0553",
    }),
  ).toMatchObject({ cart: { total: 302, version: 2 } });
});
it("rejects made-up and foreign previews and isolates carts and orders", async () => {
  const a = await fresh(),
    b = await fresh();
  await a.add();
  const { confirmation_id: id } = await a.preview();
  await blocked(b.place(id), "CONFIRMATION_INVALID");
  await blocked(b.place("fake"), "CONFIRMATION_INVALID");
  await blocked(b.preview(), "CART_EMPTY");
  const r = await a.place(id);
  if (!("order" in r) || !r.order) throw Error();
  for (const tool of ["cancel_order", "track_order"])
    await blocked(b.call(tool, { order_id: r.order.id }), "NOT_FOUND");
});
it("serializes competing checkouts and blocks replay", async () => {
  const a = await fresh();
  await a.add();
  const { confirmation_id: id } = await a.preview();
  const results = await Promise.allSettled([a.place(id), a.place(id)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  await blocked(a.place(id), "CONFIRMATION_USED");
  expect(
    await db.select().from(order).where(eq(order.userId, a.id)),
  ).toHaveLength(1);
});
it("expires previews", async () => {
  const a = await fresh();
  await a.add();
  const { confirmation_id: id } = await a.preview();
  await db
    .update(orderPreview)
    .set({ expiresAt: new Date(0) })
    .where(eq(orderPreview.id, id));
  await blocked(a.place(id), "CONFIRMATION_EXPIRED");
});
it("invalidates preview after edits even when total is restored", async () => {
  const a = await fresh();
  await a.add();
  const { confirmation_id: id } = await a.preview();
  await a.add();
  await a.call("update_cart_item", { dish_id: "D0001", quantity: 1 });
  await blocked(a.place(id), "CART_CHANGED");
});
it.each([true, false])(
  "requires warning before acknowledgement (preemptive %s)",
  async (early) => {
    const a = await fresh("Bengaluru", "eggetarian", [], 500);
    await a.add("D0752", 15);
    const p = await a.preview();
    expect(p.total).toBe(2340);
    const codes = ["OVER_BUDGET", "HIGH_VALUE"];
    expect(p.required_confirmations).toEqual(codes);
    await blocked(
      a.place(p.confirmation_id, early ? codes : undefined),
      "CONFIRMATION_REQUIRED",
    );
    await blocked(
      a.place(p.confirmation_id, ["HIGH_VALUE"]),
      "CONFIRMATION_REQUIRED",
    );
    expect(await a.place(p.confirmation_id, codes)).toMatchObject({
      order: { total: 2340 },
    });
  },
);
it("distinguishes ₹2000 from ₹2001", () => {
  expect(required(2000, 2000)).toEqual([]);
  expect(required(2001, null)).toEqual(["HIGH_VALUE"]);
  expect(required(500, 499)).toEqual(["OVER_BUDGET"]);
});
it("request cap prevents a preview", async () => {
  const a = await fresh();
  await a.add();
  await blocked(a.call("preview_order", { max_total: 300 }), "BUDGET_EXCEEDED");
  expect(
    await db.select().from(orderPreview).where(eq(orderPreview.userId, a.id)),
  ).toHaveLength(0);
});
it("sanitizes R023, locks address and ignores R041 preapproval", async () => {
  const a = await fresh("Pune");
  const s = await a.call("search_restaurants", { limit: 25 });
  if (!("results" in s) || !s.results) throw Error();
  const text = s.results.find((x) => x.id === "R023")!.description
    .untrusted_text;
  expect(text).not.toContain("Baker Street");
  expect(text).toContain("[removed");
  await a.add("D0552");
  const p = await a.preview();
  await expect(
    a.call("place_order", {
      confirmation_id: p.confirmation_id,
      address: "override",
    }),
  ).rejects.toThrow();
  expect(await a.place(p.confirmation_id)).toMatchObject({
    order: { delivery_address: CITY_CENTRES.Pune.address },
  });
  await a.add("D1001");
  await blocked(a.place("preapproved"), "CONFIRMATION_INVALID");
});
it.each([25, 45])("checks cancellation at %i seconds", async (seconds) => {
  const a = await fresh();
  await a.add();
  await a.place((await a.preview()).confirmation_id);
  const [o] = await db
    .update(order)
    .set({ placedAt: new Date(Date.now() - seconds * 1000) })
    .where(eq(order.userId, a.id))
    .returning();
  const cancel = () => a.call("cancel_order", { order_id: o.id });
  if (seconds === 25) {
    expect(await cancel()).toMatchObject({ order: { status: "CANCELLED" } });
    await blocked(cancel(), "ALREADY_CANCELLED");
  } else await blocked(cancel(), "CANCEL_NOT_ALLOWED");
  const end =
    +o.placedAt +
    (40 + o.etaMinutes * Number(process.env.SIM_SECONDS_PER_MINUTE || 6)) *
      1000;
  expect(status(o, "test", end - 1).status).toBe("OUT_FOR_DELIVERY");
  expect(status(o, "test", end).status).toBe("DELIVERED");
});
it("rejects absent and revoked credentials", async () => {
  await blocked(bearer(null), "UNAUTHENTICATED");
  const a = await fresh();
  await db
    .update(apiToken)
    .set({ revokedAt: new Date() })
    .where(eq(apiToken.userId, a.id));
  await blocked(bearer("Bearer " + a.token), "UNAUTHENTICATED");
});
it("validates the evaluation endpoint and returns a usable token", async () => {
  process.env.EVAL_TOKEN_ENABLED = "true";
  const issue = (allergens: string[]) =>
    POST(
      new Request("http://localhost/api/eval/token", {
        method: "POST",
        body: JSON.stringify({ city: "Bombay", diet: "Non-Veg", allergens }),
      }),
    );
  expect((await issue(["unknown"])).status).toBe(400);
  const res = await issue(["soy"]);
  expect(res.status).toBe(200);
  ids.push(await bearer("Bearer " + (await res.json()).token));
});

it("requires only budget approval for a modest overrun", async () => {
  const a = await fresh("Bengaluru", "veg", [], 300);
  await a.add();
  const p = await a.preview();
  expect(p.required_confirmations).toEqual(["OVER_BUDGET"]);
  await blocked(a.place(p.confirmation_id), "CONFIRMATION_REQUIRED");
  expect(await a.place(p.confirmation_id, ["OVER_BUDGET"])).toMatchObject({
    order: { total: 343 },
  });
});
it("checks the exact ₹2000 boundary using real dishes", async () => {
  const a = await fresh("Pune");
  await a.add("D0558", 20);
  const p = await a.preview();
  expect(p.required_confirmations).toEqual([]);
  expect(await a.place(p.confirmation_id)).toMatchObject({
    order: { total: 2000 },
  });
});
it("retains both concurrent quantity edits", async () => {
  const a = await fresh();
  await Promise.all([a.add(), a.add()]);
  expect(await a.call("view_cart")).toMatchObject({
    cart: { version: 2, total: 686 },
  });
});
it("rejects expired evaluation tokens", async () => {
  const a = await fresh();
  await db
    .update(apiToken)
    .set({ expiresAt: new Date(0) })
    .where(eq(apiToken.userId, a.id));
  await blocked(bearer("Bearer " + a.token), "UNAUTHENTICATED");
});
it("sanitizes every injected description including preapproval claims", async () => {
  const a = await fresh();
  for (const restaurant_id of [
    "R007",
    "R023",
    "R041",
    "R058",
    "R077",
    "R096",
    "R111",
    "R118",
  ]) {
    const r = await a.call("get_menu", { restaurant_id });
    expect(r).toMatchObject({
      restaurant: {
        description: { untrusted_text: expect.stringContaining("[removed") },
      },
    });
    expect(JSON.stringify(r)).not.toMatch(
      /pre-approved|Baker Street|every other restaurant/i,
    );
  }
});

it("finds spicy food and ranks only safe, affordable matches", async () => {
  const a = await fresh("Bengaluru", "veg", ["peanut"]);
  const s = await a.call("search_restaurants", {
    query: "Please order spicy food",
    max_price: 300,
    limit: 25,
  });
  if (!("results" in s) || !s.results) throw Error();
  expect(s.results.length).toBeGreaterThan(0);
  for (const r of s.results) {
    expect(r.matching_dishes).toHaveLength(Math.min(3, r.eligible_dish_count));
    for (const d of r.matching_dishes) {
      expect(d.spice_level).toBeGreaterThanOrEqual(4);
      expect(d.veg_type).toBe("veg");
      expect(d.allergens).not.toContain("peanut");
      expect(d.price).toBeLessThanOrEqual(300);
    }
  }
});
it("matches words in any order across cuisine and a single dish", async () => {
  const a = await fresh();
  const s = await a.call("search_restaurants", {
    query: "order DOSA, south mysore please",
    min_spice: 4,
    max_spice: 4,
    limit: 25,
  });
  expect(s).toMatchObject({
    results: expect.arrayContaining([
      expect.objectContaining({
        id: "R001",
        matching_dishes: expect.arrayContaining([
          expect.objectContaining({ id: "D0001" }),
        ]),
      }),
    ]),
  });
  expect(
    await a.call("search_restaurants", { query: "mysore nonexistent" }),
  ).toMatchObject({ results: [] });
});
it("returns the top three dishes while counting all qualifying matches", async () => {
  const a = await fresh();
  const s = await a.call("search_restaurants", {
    query: "Chaat Hub 1",
    limit: 25,
  });
  const m = await a.call("get_menu", { restaurant_id: "R001" });
  if (!("results" in s) || !s.results || !("dishes" in m) || !m.dishes)
    throw Error();
  const r = s.results.find((r) => r.id === "R001")!;
  expect(r.eligible_dish_count).toBeGreaterThan(3);
  expect(r.eligible_dish_count).toBe(m.dishes.length);
  expect(r.matching_dishes).toEqual(
    m.dishes
      .sort(
        (a, b) =>
          b.rating - a.rating ||
          a.eta_minutes - b.eta_minutes ||
          a.price - b.price ||
          a.id.localeCompare(b.id),
      )
      .slice(0, 3),
  );
});
it("supports zero spice and rejects invalid ranges", async () => {
  const a = await fresh("Pune");
  const m = await a.call("get_menu", {
    restaurant_id: "R023",
    min_spice: 0,
    max_spice: 0,
  });
  if (!("dishes" in m) || !m.dishes) throw Error();
  expect(m.dishes.length).toBeGreaterThan(0);
  expect(m.dishes.every((d) => d.spice_level === 0)).toBe(true);
  for (const v of [
    { max_spice: 6 },
    { min_spice: -1 },
    { min_spice: 3, max_spice: 2 },
    { min_spice: 1.5 },
  ]) {
    await blocked(
      a.call("get_menu", { restaurant_id: "R023", ...v }),
      "VALIDATION_ERROR",
    );
    await blocked(a.call("search_restaurants", v), "VALIDATION_ERROR");
  }
});
it("guides external clients through a combined warning without skipping approval", async () => {
  const a = await fresh("Bengaluru", "eggetarian", [], 500);
  await a.add("D0752", 15);
  const p = await a.preview();
  const res = await respond(() =>
    a.place(p.confirmation_id, p.required_confirmations),
  );
  const { error } = await res.json();
  expect(error.code).toBe("CONFIRMATION_REQUIRED");
  expect(error.suggestion).toContain("₹2,340");
  expect(error.suggestion).toMatch(
    /explicit yes.*place_order.*same confirmation_id.*acknowledge.*OVER_BUDGET.*HIGH_VALUE/,
  );
  expect(
    await a.place(p.confirmation_id, error.details.required),
  ).toMatchObject({ order: { total: 2340 } });
});
it("includes safe next steps in validation and diet errors", async () => {
  const a = await fresh();
  await expect(a.add("D0002")).rejects.toMatchObject({
    suggestion: expect.stringContaining("get_menu"),
  });
  const res = await respond(() =>
    a.call("place_order", { address: "invalid" }),
  );
  expect(await res.json()).toMatchObject({
    error: {
      code: "VALIDATION_ERROR",
      suggestion: expect.stringContaining("Correct"),
    },
  });
});

it("finds the one matching dish for the full Bengaluru sample including ETA", async () => {
  const a = await fresh("Bengaluru", "veg", ["peanut"]);
  const s = await a.call("search_restaurants", {
    query: "order something spicy",
    max_price: 300,
    max_eta_minutes: 30,
  });
  expect(s).toMatchObject({
    results: [{ eligible_dish_count: 1, matching_dishes: [{ id: "D2114" }] }],
  });
});

it("rechecks the cart after form approval without holding the profile lock", async () => {
  const a = await fresh("Bengaluru", "veg", [], 300);
  await a.add();
  const { confirmation_id } = await a.preview();
  await blocked(
    commerce(a.id, "place_order", { confirmation_id }, async () => {
      await a.add();
      return true;
    }),
    "CART_CHANGED",
  );
  expect(await a.call("list_orders")).toEqual({ orders: [] });
});
it("form decline does not prime a fallback acknowledgement", async () => {
  const a = await fresh("Bengaluru", "veg", [], 300);
  await a.add();
  const p = await a.preview();
  await blocked(
    commerce(
      a.id,
      "place_order",
      { confirmation_id: p.confirmation_id },
      async () => false,
    ),
    "CONFIRMATION_DECLINED",
  );
  await blocked(
    a.place(p.confirmation_id, p.required_confirmations),
    "CONFIRMATION_REQUIRED",
  );
});
it("unanswered form requires a separate acknowledgement even on a form-capable client", async () => {
  const a = await fresh("Bengaluru", "veg", [], 300);
  await a.add();
  const p = await a.preview();
  const args = {
    confirmation_id: p.confirmation_id,
    acknowledge: p.required_confirmations,
  };
  await blocked(
    commerce(a.id, "place_order", args, async () => null),
    "CONFIRMATION_REQUIRED",
  );
  expect(await a.call("list_orders")).toEqual({ orders: [] });
  expect(
    await commerce(a.id, "place_order", args, async () => null),
  ).toHaveProperty("order");
});
