import { hinglish, localIntent } from "../src/lib/genie/intent";
import { afterAll, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import { db, schema } from "../src/db";
import { bearer, evaluation } from "../src/lib/access";
import { turn } from "../src/lib/genie/turn";
it("hinglish", () => {
  const cases: [string, string][] = [
    ["isko do kar do", "make it two"],
    ["3 kar do", "make it 3"],
    ["thoda kam teekha wala de do", "swap for something less spicy"],
    ["kuch aur dikhao", "show me other options"],
    ["aur options dikhao", "show me other options"],
    ["mera usual", "my usual"],
    ["doosra wala", "the second one"],
    ["ek masala dosa order kar do", "ek masala dosa order"],
    ["add dosa and idli", "add dosa and idli"],
    ["do you have dosa", "do you have dosa"],
  ];
  for (const [a, b] of cases) expect(hinglish(a), a).toBe(b);
  expect(
    localIntent("kuch teekha chahiye 300 se kam, 30 min mein"),
  ).toMatchObject({ budget: 300, minutes: 30, minSpice: 4 });
  expect(localIntent("bina moongphali ke paneer tikka")).toMatchObject({
    avoid: ["peanut"],
  });
  expect(localIntent("anda nahi, veg wala khana")).toMatchObject({
    avoid: ["egg"],
    diet: "veg",
  });
  expect(localIntent("aadhe ghante mein kuch halka")).toMatchObject({
    minutes: 30,
    maxSpice: 2,
  });
  expect(localIntent("isko do kar do")).toMatchObject({
    action: "quantity",
    quantity: 2,
  });
});

const users: string[] = [];
afterAll(async () => {
  vi.unstubAllEnvs();
  if (users.length)
    await db.delete(schema.user).where(inArray(schema.user.id, users));
});

it("a Hinglish conversation works without the model", async () => {
  // This test checks the offline path, so it must not depend on a local API key.
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  const { token } = await evaluation({
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
  });
  const id = await bearer("Bearer " + token);
  users.push(id);
  const send = async (text: string) => {
    let reply = "";
    let items = -1;
    await turn(id, { text }, (e) => {
      if (typeof e.text === "string") reply += e.text;
      if (e.cart) items = (e.cart as { item_count: number }).item_count;
    });
    return { reply, items };
  };
  const a = await send("ek mysore masala dosa order kar do");
  expect(a.items).toBe(1);
  const b = await send("isko do kar do");
  expect(b.items).toBe(2);
  // Browsing in Hinglish must never change the cart.
  const c = await send("kam teekha wala dikhao");
  expect(c.reply).not.toMatch(/couldn.t find (?:thoda|kam|wala|dikhao)/i);
  expect(c.reply).toMatch(/unchanged/i);
  expect([-1, 2]).toContain(c.items);
  const d = await send("kuch aur dikhao");
  expect(d.reply).not.toMatch(/couldn.t find (?:kuch|aur|dikhao)/i);
});

it("Hinglish show requests are read-only", async () => {
  const { showVerb } = await import("../src/lib/genie/intent");
  for (const t of [
    "kam teekha wala dikhao",
    "thoda kam teekha wala dikhao",
    "paneer wala dikhao",
    "kuch halka batao",
  ]) {
    expect(localIntent(t).action, t).toBe("browse");
    expect(showVerb.test(t), t).toBe(true); // model path: mutating tools refused
  }
  expect(localIntent("kam teekha wala dikhao")).toMatchObject({
    maxSpice: 2,
    query: "",
  });
  expect(localIntent("kam teekha wala de do").action).toBe("swap");
  expect(localIntent("ek dosa order kar do").action).not.toBe("browse");
});
