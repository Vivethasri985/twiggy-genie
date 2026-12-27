import { afterAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "../src/db";
import { bearer, evaluation } from "../src/lib/access";
import { turn } from "../src/lib/genie/turn";
import { connect } from "../src/lib/genie/client";
import { describe as wants, parseGroup, plan } from "../src/lib/genie/group";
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
  it("handles Codex's review cases", () => {
    const one = (t: string) => parseGroup(t)!.members[0];
    expect(
      one("group order for 2: Riya has a dairy allergy, me").avoid,
    ).toEqual(["dairy"]);
    expect(
      one("group order for 2: Riya is eggetarian without egg; me"),
    ).toMatchObject({
      diet: "eggetarian",
      avoid: ["egg"],
    });
    expect(one("group order for 2: Arjun vegetarian no chicken, me").diet).toBe(
      "veg",
    );
    expect(one("group order for 2: Arjun wants chicken, me").diet).toBe(
      "nonveg",
    );
    const veg = parseGroup(
      "group order for 3 vegetarians: Riya, Arjun no dairy, me",
    )!;
    expect(veg.members.map((m) => m.diet)).toEqual(["veg", "veg", "veg"]);
    expect(veg.members[1].avoid).toEqual(["dairy"]);
    const all = parseGroup("group order for 2: Riya, me, all jain")!;
    expect(all.members.map((m) => m.diet)).toEqual(["jain", "jain"]);
    expect(parseGroup("group order for 2: Riya, me, budget: 200")!.budget).toBe(
      200,
    );
    expect(
      parseGroup(
        "group order for 3 within 30 minutes, 600 total: Riya, Arjun, me",
      ),
    ).toMatchObject({ minutes: 30, budget: 600 });
    const both = parseGroup("Group order for 2: both vegetarian")!;
    expect(both.members.map((m) => m.diet)).toEqual(["veg", "veg"]);
    const mixed = parseGroup(
      "group order for 2: Riya no dairy, no gluten, Arun is Jain",
    )!;
    expect(mixed.members).toMatchObject([
      { name: "Riya", avoid: ["dairy", "gluten"] },
      { name: "Arun", diet: "jain" },
    ]);
    // Final audit: allergy wording, vegan, Indian number separators.
    const allergy = parseGroup(
      "Group order for 3: Riya has a peanut allergy, Arjun no dairy, I eat anything, ₹600 total",
    )!;
    expect(allergy.members[0].avoid).toEqual(["peanut"]);
    expect(
      parseGroup(
        "Group order for 2: Riya has allergies to soy and gluten, me",
      )!.members[0].avoid.sort(),
    ).toEqual(["gluten", "soy"]);
    expect(
      parseGroup("group order for 2: Riya dairy, me")!.members[0].avoid,
    ).toEqual(["dairy"]);
    expect(
      parseGroup("group order for 2: Riya wants paneer, me")!.members[0].avoid,
    ).toEqual([]);
    const vegan = parseGroup("group order for 2: Arjun is vegan, me")!
      .members[0];
    expect(vegan).toMatchObject({ diet: "veg", vegan: true });
    expect(vegan.avoid.sort()).toEqual(["dairy", "egg"]);
    expect(wants(vegan)).toBe("Vegan (veg · no dairy · no egg)");
    expect(
      parseGroup("group order for 2: Riya, me, ₹1,200 total")!.budget,
    ).toBe(1200);
    expect(
      parseGroup("group order for 2 within 30 minutes: Riya, me"),
    ).toMatchObject({
      minutes: 30,
      budget: undefined,
      members: [{ name: "Riya" }, { name: "You" }],
    });
    expect(parseGroup("Table for 2 pm tomorrow")).toBeNull();
    expect(parseGroup("table for 4")).toBeNull();
    expect(parseGroup("table for 4 at 8")).toBeNull();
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
  it("never seats a dish slower than the time asked for", () => {
    const quick = { ...parseGroup("group order for 2 in 25 min: Asha, Ravi")! };
    const slow = { ...dish("S", 100, 5), eta_minutes: 35 };
    const fast = { ...dish("F", 120, 4), eta_minutes: 25 };
    const [p] = plan(
      [
        {
          restaurant: { id: "R1", name: "One", rating: 4 },
          menus: [
            [slow, fast],
            [slow, fast],
          ],
        },
      ],
      quick,
    );
    expect(p.eta_minutes).toBeLessThanOrEqual(25);
    expect(
      plan(
        [
          {
            restaurant: { id: "R1", name: "One", rating: 4 },
            menus: [[slow], [fast]],
          },
        ],
        quick,
      ),
    ).toEqual([]);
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
    // A plan is never added on top of an existing tray (its total would be wrong).
    await ask(
      id,
      "Group order for 3: Riya is Jain, Arjun no dairy, I eat anything, ₹600 total",
    );
    const again = await ask(id, "Add the group order");
    expect(again.reply).toMatch(
      /Your tray already has items|no group plan yet/,
    );
    expect((await tray(id)).reduce((s, i) => s + i.quantity, 0)).toBe(3);
    // Following the refusal's own advice works: clear, then add the plan.
    await ask(id, "clear my cart");
    const planned = await ask(
      id,
      "Group order for 3: Riya is Jain, Arjun no dairy, I eat anything, ₹600 total",
    );
    expect(planned.group).toBeDefined();
    // Something lands in the tray outside this chat (e.g. another tab).
    const elsewhere = await connect(id, () => {});
    await elsewhere.call("add_to_cart", {
      dish_id: planned.group!.seats[0].dish.id,
      quantity: 1,
    });
    await elsewhere.close();
    const blocked = await ask(id, "Add the group order");
    expect(blocked.reply).toContain("Your tray already has items");
    await ask(id, "clear my cart");
    const retried = await ask(id, "Add the group order");
    expect(retried.reply).toContain("nothing is ordered until you confirm");
    await ask(id, "clear my cart");
    const tight = await ask(
      id,
      "Group order for 3: Riya, Arjun, me, budget: 200",
    );
    if (tight.group) expect(tight.group.total).toBeLessThanOrEqual(200);
    else expect(tight.reply).toContain("couldn't seat");
    // A declared allergy is never seated (the account here does not exclude peanut).
    const { token: t2 } = await evaluation({
      city: "Bengaluru",
      diet: "veg",
      allergens: [],
    });
    const id2 = await bearer("Bearer " + t2);
    users.push(id2);
    const pea = await ask(
      id2,
      "Group order for 3: Riya has a peanut allergy, Arjun no dairy, I eat anything, ₹600 total",
    );
    if (pea.group) {
      expect(pea.group.seats[0].wants).toBe("no peanut");
      const seat = await db
        .select()
        .from(schema.dish)
        .where(eq(schema.dish.id, pea.group.seats[0].dish.id));
      expect(seat[0].allergens).not.toContain("peanut");
    } else expect(pea.reply).toContain("couldn't seat");
    const orders = await db
      .select()
      .from(schema.order)
      .where(eq(schema.order.userId, id));
    expect(orders).toHaveLength(0);
  });
});
