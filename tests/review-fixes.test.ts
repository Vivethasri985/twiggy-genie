import { afterAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "../src/db";
import { bearer, evaluation } from "../src/lib/access";
import { turn } from "../src/lib/genie/turn";
import { localIntent } from "../src/lib/genie/intent";
import { replyUnderBlocks, visibleReply } from "../src/lib/ui/optionsReply";

const users: string[] = [];
afterAll(async () => {
  vi.unstubAllEnvs();
  if (users.length)
    await db.delete(schema.user).where(inArray(schema.user.id, users));
});

/** One offline turn for a fresh veg Bengaluru user; returns reply and cart. */
async function offline(text: string) {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  const { token } = await evaluation({
    city: "Bengaluru",
    diet: "veg",
    allergens: [],
  });
  const id = await bearer("Bearer " + token);
  users.push(id);
  let reply = "";
  await turn(id, { text }, (e) => {
    if (typeof e.text === "string") reply += e.text;
  });
  const items = await db
    .select({ quantity: schema.cartItem.quantity, name: schema.dish.name })
    .from(schema.cartItem)
    .innerJoin(schema.cart, eq(schema.cart.id, schema.cartItem.cartId))
    .innerJoin(schema.dish, eq(schema.dish.id, schema.cartItem.dishId))
    .where(eq(schema.cart.userId, id));
  return { reply, items };
}

describe("quick-search quantities and browsing (Codex review)", () => {
  it("parses add N and refuses zero", () => {
    expect(localIntent("Add 2 masala dosa")).toMatchObject({
      quantity: 2,
      query: "masala dosa",
    });
    expect(localIntent("add two masala dosa").quantity).toBe(2);
    expect(localIntent("Add 0 masala dosa")).toMatchObject({
      action: "clarify",
      quantity: null,
    });
    expect(localIntent("Show me the best dosa").action).toBe("browse");
    expect(localIntent("list paneer dishes under 300").action).toBe("browse");
    expect(localIntent("add the best dosa").action).toBe("find");
  });

  it("adds exactly two for 'Add 2 masala dosa'", async () => {
    const { items } = await offline("Add 2 masala dosa");
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(2);
    expect(items[0].name.toLowerCase()).toContain("masala dosa");
  });

  it("adds nothing for 'Add 0 masala dosa'", async () => {
    const { items } = await offline("Add 0 masala dosa");
    expect(items).toHaveLength(0);
  });

  it("only lists for 'Show me the best dosa'", async () => {
    const { reply, items } = await offline("Show me the best dosa");
    expect(items).toHaveLength(0);
    expect(reply).toContain("Your cart is unchanged");
  });
});

describe("text above option cards", () => {
  const cards = [
    { name: "Gulab Jamun (Combo)", restaurant: { name: "Desi Cafe 55" } },
    { name: "Lemon Rice", restaurant: { name: "Sweet Corner 85" } },
  ];
  it("hides plain repeats and headings, keeps the question", () => {
    const reply =
      "Desi Cafe 55\n1. Gulab Jamun (Combo) · ₹100 · 61 min\n2. Lemon Rice at Sweet Corner 85 - ₹120, ~30 mins\nWhich would you like? Your cart is unchanged.";
    expect(visibleReply(reply, cards)).toBe(
      "Which would you like? Your cart is unchanged.",
    );
  });
  it("keeps numbered lines that carry a warning or refusal", () => {
    const reply =
      "1. Gulab Jamun (Combo) · ₹100 · 61 min\n2. Lemon Rice · ₹120 · contains peanut, not added\n3. Kheer was not added: it lists tree nut";
    expect(visibleReply(reply, cards)).toBe(
      "2. Lemon Rice · ₹120 · contains peanut, not added\n3. Kheer was not added: it lists tree nut",
    );
  });
  it("leaves the reply alone without cards", () => {
    expect(visibleReply("1. A\n2. B", [])).toBe("1. A\n2. B");
  });
});

describe("text under safety cards", () => {
  const peanut = [{ status: "ALLERGEN_CONFLICT", allergens: ["peanut"] }];
  it("hides a reply the card already covers", () => {
    expect(
      replyUnderBlocks(
        "Lemon Rice lists peanut, an allergen you've excluded. Want alternatives without peanut?",
        peanut,
      ),
    ).toBe("");
  });
  it("keeps a reply that also warns about another allergen", () => {
    const reply =
      "I haven't added Lemon Rice (peanut).\n2. Kheer · ₹90 · lists dairy, so I left it out too.";
    expect(replyUnderBlocks(reply, peanut)).toBe(reply);
  });
  it("keeps diet, budget and closed warnings no card covers", () => {
    for (const reply of [
      "Also, Egg Curry doesn't fit your vegetarian diet.",
      "Adding both would go over your budget.",
      "Dosa Co 25 is closed right now.",
    ])
      expect(replyUnderBlocks(reply, peanut)).toBe(reply);
  });
  it("does not mistake a blocked dish's own name for another warning", () => {
    expect(
      replyUnderBlocks(
        "Egg Fried Rice lists soy, an allergen you've excluded. Want alternatives without soy?",
        [
          {
            status: "ALLERGEN_CONFLICT",
            allergens: ["soy"],
            dish: "Egg Fried Rice",
          },
        ],
      ),
    ).toBe("");
    expect(
      replyUnderBlocks("Paneer Tikka lists peanut. Want alternatives?", peanut),
    ).toBe("");
  });
  it("hides a budget reply when the budget card covers it", () => {
    expect(
      replyUnderBlocks("That would exceed your budget.", [
        { status: "BUDGET_EXCEEDED" },
      ]),
    ).toBe("");
  });
});
