import { afterAll, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import { db, schema } from "../src/db";
import { bearer, evaluation } from "../src/lib/access";
import { turn } from "../src/lib/genie/turn";
import { istMinutes, mealAt } from "../src/components/open-kitchen/MealIdeas";
import { matches } from "../src/components/open-kitchen/DishRecommendation";
import type { DishCard, Restrictions } from "../src/lib/genie/events";

const users: string[] = [];
afterAll(async () => {
  vi.unstubAllEnvs();
  if (users.length)
    await db.delete(schema.user).where(inArray(schema.user.id, users));
});

it("picks the meal from Indian Standard Time", () => {
  // 02:00 UTC is 07:30 IST, whatever the device's own time zone.
  expect(istMinutes(new Date("2026-12-26T02:00:00Z"))).toBe(7 * 60 + 30);
  const at = (h: number, m = 0) => mealAt(h * 60 + m).label;
  expect(at(7)).toBe("Breakfast");
  expect(at(10, 59)).toBe("Breakfast");
  expect(at(11)).toBe("Lunch");
  expect(at(16, 30)).toBe("Evening snacks");
  expect(at(20)).toBe("Dinner");
  expect(at(22, 30)).toBe("Late night");
  expect(at(2)).toBe("Late night");
  expect(at(5)).toBe("Breakfast");
});

it("meal idea chips browse without changing the cart", async () => {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  const { token } = await evaluation({
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
  });
  const id = await bearer("Bearer " + token);
  users.push(id);
  for (const word of ["dosa", "biryani", "gulab jamun"]) {
    let reply = "";
    const calls: string[] = [];
    await turn(id, { text: `Show me ${word} options` }, (e) => {
      if (typeof e.text === "string") reply += e.text;
      if (e.trace) calls.push((e.trace as { name: string }).name);
    });
    expect(calls).not.toContain("add_to_cart");
    // Every listed dish has the word in its own name (not just its restaurant's).
    const listed = reply.split("\n").filter((l) => /^\d+\. /.test(l));
    for (const line of listed) expect(line.toLowerCase()).toContain(word);
    if (word === "dosa") expect(listed.length).toBeGreaterThan(0);
  }
});

it("only claims a preference match when diet and allergens really fit", () => {
  const dish = (o: Partial<DishCard>) =>
    ({
      veg_type: "veg",
      jain_friendly: false,
      allergens: [],
      ...o,
    }) as DishCard;
  const limits = (o: Partial<Restrictions>) =>
    ({ diet: "veg", avoid: ["peanut"], ...o }) as Restrictions;
  expect(matches(dish({}), limits({}))?.ok).toBe(true);
  expect(matches(dish({ allergens: ["peanut"] }), limits({}))?.ok).toBe(false);
  expect(matches(dish({ veg_type: "nonveg" }), limits({}))?.ok).toBe(false);
  expect(
    matches(dish({ veg_type: "egg" }), limits({ diet: "eggetarian" }))?.ok,
  ).toBe(true);
  expect(matches(dish({}), limits({ diet: "jain" }))?.ok).toBe(false);
  expect(matches(dish({}), undefined)).toBeUndefined();
});
