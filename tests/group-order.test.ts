import { afterAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "../src/db";
import { bearer, evaluation } from "../src/lib/access";
import { turn } from "../src/lib/genie/turn";
import { parseGroup, plan } from "../src/lib/genie/group";
import type { GroupPlan } from "../src/lib/genie/events";

describe("parseGroup", () => {
  it("reads people, limits, budget and time", () => {
    expect(
      parseGroup(
        "Group order for 3: Riya is Jain, Arjun no dairy, I eat anything, ₹600 total",
      ),
    ).toEqual({
      size: 3,
      budget: 600,
      minutes: undefined,
      members: [
        { name: "Riya", diet: "jain", avoid: [], spice: undefined },
        { name: "Arjun", diet: undefined, avoid: ["dairy"], spice: undefined },
        { name: "You", diet: "nonveg", avoid: [], spice: undefined },
      ],
    });
    const g = parseGroup(
      "table for four in 45 min: Meera vegetarian and spicy; Kabir allergic to peanuts and gluten",
    )!;
    expect(g.size).toBe(4);
    expect(g.minutes).toBe(45);
    expect(g.members[0]).toMatchObject({
      name: "Meera",
      diet: "veg",
      spice: "spicy",
    });
    expect(g.members[1].avoid.sort()).toEqual(["gluten", "peanut"]);
    expect(g.members.slice(2).map((m) => m.name)).toEqual([
      "Guest 3",
      "Guest 4",
    ]);
  });
  it("ignores ordinary requests, including the eval dataset's", () => {
    for (const t of [
      "Chicken biryani for two in Delhi",
      "Paneer biryani for two",
      "order for 2 people",
      "group order for 1: me",
      "group order for 9: everyone",
    ])
      expect(parseGroup(t)).toBeNull();
  });
});

describe("plan", () => {
  const dish = (id: string, price: number, rating = 4) => ({
    id,
    name: id,
    price,
    rating,
    spice_level: 2,
    veg_type: "veg",
    jain_friendly: true,
    allergens: [],
    eta_minutes: 30,
  });
  const req = parseGroup("group order for 2: Asha, Ravi, ₹300 total")!;
  it("keeps to the budget by swapping to cheaper eligible dishes", () => {
    const [p] = plan(
      [
        {
          restaurant: { id: "R1", name: "One", rating: 4 },
          menus: [
            [dish("A", 250, 4.9), dish("B", 120, 4.5)],
            [dish("C", 260, 4.8), dish("D", 140, 4.4)],
          ],
        },
      ],
      req,
    );
    expect(p.total).toBeLessThanOrEqual(300);
    expect(new Set(p.seats.map((s) => s.dish.id)).size).toBe(2);
  });
  it("skips a kitchen where someone has nothing to eat", () => {
    expect(
      plan(
        [
          {
            restaurant: { id: "R1", name: "One", rating: 4 },
            menus: [[dish("A", 100)], []],
          },
        ],
        req,
      ),
    ).toEqual([]);
  });
});

const users: string[] = [];
afterAll(async () => {
  vi.unstubAllEnvs();
  if (users.length)
    await db.delete(schema.user).where(inArray(schema.user.id, users));
});

async function ask(id: string, text: string) {
  let reply = "";
  let group: GroupPlan | undefined;
  await turn(id, { text }, (e) => {
    if (typeof e.text === "string") reply += e.text;
    if ("group" in e) group = e.group as GroupPlan;
  });
  return { reply, group };
}
const tray = (id: string) =>
  db
    .select({
      dishId: schema.cartItem.dishId,
      quantity: schema.cartItem.quantity,
    })
    .from(schema.cartItem)
    .innerJoin(schema.cart, eq(schema.cart.id, schema.cartItem.cartId))
    .where(eq(schema.cart.userId, id));

describe("group order turn (offline)", () => {
  it("plans one table that fits everyone, adds only when asked, never orders", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    const { token } = await evaluation({
      city: "Bengaluru",
      diet: "veg",
      allergens: ["peanut"],
    });
    const id = await bearer("Bearer " + token);
    users.push(id);

    const first = await ask(
      id,
      "Group order for 3: Riya is Jain, Arjun no dairy, I eat anything, ₹600 total",
    );
    const g = first.group!;
    expect(g).toBeDefined();
    expect(g.seats.map((s) => s.name)).toEqual(["Riya", "Arjun", "You"]);
    expect(g.total).toBeLessThanOrEqual(600);
    expect(first.reply).toContain("Nothing is in your tray yet");
    expect(await tray(id)).toHaveLength(0);

    // Check every seat against the catalogue, not the plan's own words.
    const rows = await db
      .select()
      .from(schema.dish)
      .where(
        inArray(
          schema.dish.id,
          g.seats.map((s) => s.dish.id),
        ),
      );
    const byId = new Map(rows.map((d) => [d.id, d]));
    for (const s of g.seats) {
      const d = byId.get(s.dish.id)!;
      expect(d.restaurantId).toBe(g.restaurant.id);
      expect(d.vegType).toBe("veg"); // the account's own profile applies to everyone
      expect(d.allergens).not.toContain("peanut");
    }
    expect(byId.get(g.seats[0].dish.id)!.jainFriendly).toBe(true);
    expect(byId.get(g.seats[1].dish.id)!.allergens).not.toContain("dairy");

    const other = await ask(id, "Try another kitchen");
    if (g.alternatives > 0)
      expect(other.group!.restaurant.id).not.toBe(g.restaurant.id);

    const added = await ask(id, "Add the group order");
    expect(added.reply).toContain("nothing is ordered until you confirm");
    const items = await tray(id);
    expect(items.reduce((s, i) => s + i.quantity, 0)).toBe(3);
    const orders = await db
      .select()
      .from(schema.order)
      .where(eq(schema.order.userId, id));
    expect(orders).toHaveLength(0);
  });
});
