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
async function chat(budget = 500, city = "Bengaluru") {
  const { token } = await evaluation({
    city,
    diet: "veg",
    allergens: ["peanut"],
    budget,
  });
  const id = await bearer("Bearer " + token);
  users.push(id);
  async function send(text: string, approval?: string, extra = false) {
    let key: string | undefined;
    let message = "";
    let fallback: unknown;
    let dishId: string | undefined;
    const calls: string[] = [];
    await turn(id, { text, approval, extra }, (e) => {
      if (e.fallback) fallback = e.fallback;
      if (typeof e.approval === "string") key = e.approval;
      if (typeof e.text === "string") message += e.text;
      if (e.cart)
        dishId = (e.cart as { items: { dish: { id: string } }[] }).items[0]
          ?.dish.id;
      if (e.trace) calls.push((e.trace as { name: string }).name);
    });
    return { key, message, calls, dishId, fallback };
  }
  return { send, id };
}
const prompt =
  "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian";
it("uses one safe fallback on timeout and still requires the approval key", async () => {
  const { send } = await chat();
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockImplementation((ms) => realTimeout(ms === 30000 ? 30 : ms));
  const provider = vi.spyOn(globalThis, "fetch").mockImplementation(
    async (_, init) =>
      new Promise<Response>((_, reject) => {
        const signal = init?.signal;
        if (!signal || signal.aborted) reject(new Error("aborted"));
        else
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
      }),
  );
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "stub");
  try {
    const first = await send("order a masala dosa");
    expect(timeout).toHaveBeenCalledWith(30000);
    expect(first.calls).toEqual([
      "view_cart",
      "search_restaurants",
      "add_to_cart",
      "preview_order",
    ]);
    expect(first.message).toContain(
      "Switched to quick search to keep things moving.",
    );
    expect(first.fallback).toBe("timeout");
    expect(first.key).toBeTruthy();
    expect((await send("yes")).calls).not.toContain("place_order");
    const browse = await send("Show me biryani");
    expect(browse.calls).toEqual(["view_cart"]);
  } finally {
    timeout.mockRestore();
    provider.mockRestore();
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  }
});
function toolResponse(name: string, args: Record<string, string | number>) {
  const parts = [
    { thoughtSignature: "c3R1Yg==", functionCall: { name, args } },
  ];
  const chunk = {
    candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }],
  };
  return new Response("data: " + JSON.stringify(chunk) + "\n\n", {
    headers: { "Content-Type": "text/event-stream" },
  });
}
it("stops after consecutive empty search and menu results without another provider call", async () => {
  const { send } = await chat();
  const provider = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      toolResponse("search_restaurants", { query: "unlistedmeal" }),
    )
    .mockResolvedValueOnce(toolResponse("get_menu", { restaurant_id: "R021" }))
    .mockRejectedValue(new Error("Unexpected extra call"));
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "stub");
  try {
    const result = await send(
      "Show me unlistedmeal under 1 in 20 minutes, no peanuts",
    );
    expect(result.calls).toEqual([
      "view_cart",
      "search_restaurants",
      "get_menu",
    ]);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(result.fallback).toBeUndefined();
    expect(result.message).toContain("match under your current limits");
    expect(result.message).toContain("time, budget");
    expect(result.message).not.toMatch(/diet|peanut|allerg/i);
    expect(result.key).toBeUndefined();
  } finally {
    provider.mockRestore();
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  }
});
it("keeps the first quota response even if the deadline interrupts retry", async () => {
  const { send } = await chat();
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockImplementation((ms) => realTimeout(ms === 30000 ? 100 : ms));
  const provider = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json(
      {
        error: {
          code: 429,
          status: "RESOURCE_EXHAUSTED",
          message: "private details",
        },
      },
      { status: 429 },
    ),
  );
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "stub");
  try {
    const result = await send("Show me biryani");
    expect(result.fallback).toBe("quota");
    expect(log).toHaveBeenCalledWith("Genie fallback", { fallback: "quota" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("private details");
  } finally {
    log.mockRestore();
    timeout.mockRestore();
    provider.mockRestore();
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  }
});
it("does not replay a mutation on a subsequent provider failure", async () => {
  const { send } = await chat();
  const { dishId } = await send("order a masala dosa");
  const provider = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      toolResponse("add_to_cart", { dish_id: dishId!, quantity: 1 }),
    )
    .mockImplementation(
      async () => new Response("unavailable", { status: 400 }),
    );
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "stub");
  try {
    const result = await send("Add another with the same spice");
    expect(result.calls).toEqual(["view_cart", "add_to_cart"]);
    expect(result.key).toBeUndefined();
    expect(result.fallback).toBe("error");
    expect(result.message).toContain("without retrying");
  } finally {
    provider.mockRestore();
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  }
});
it("adds both requested dishes together or leaves the cart alone", async () => {
  const { send } = await chat();
  const missing = await send("Order a masala dosa and a missing dish");
  expect(missing.calls).not.toContain("add_to_cart");
  expect(missing.key).toBeUndefined();
  const order = await send("Get me two masala dosa and one idli sambar");
  expect(order.message).toMatch(/2 × .*Masala Dosa/i);
  expect(order.message).toMatch(/1 × Idli Sambar/i);
  expect(order.calls.filter((n) => n === "add_to_cart")).toHaveLength(1);
  expect(order.key).toBeTruthy();
  expect((await send("make it two")).calls).toEqual(["view_cart"]);
});
it("rechecks a numbered choice and cannot replay it or borrow another account's list", async () => {
  const { send } = await chat();
  const list = await send("List two options");
  const second = list.message.split("\n")[1].split(" · ")[0].slice(3);
  expect(second.length).toBeGreaterThan(0);
  expect((await (await chat()).send("second")).calls).toEqual(["view_cart"]);
  const picked = await send("Pick the second one");
  expect(picked.calls).toEqual([
    "view_cart",
    "get_menu",
    "add_to_cart",
    "preview_order",
  ]);
  expect(picked.message).toContain(second);
  expect((await send("second")).calls).toEqual(["view_cart"]);
});
it("keeps a Hinglish price ceiling through quantity changes", async () => {
  const { send } = await chat();
  const first = await send("kuch teekha chahiye 200 ke andar");
  expect(first.key).toBeTruthy();
  const edit = await send("make it do");
  expect(edit.calls).toEqual(["view_cart"]);
  expect(edit.message).toContain("₹200");
});
it("answers spice questions from the actual cart without issuing approval", async () => {
  const { send } = await chat();
  await send("order a masala dosa");
  const reply = await send("How spicy is it?");
  expect(reply.calls).toEqual(["view_cart"]);
  expect(reply.message).toMatch(/\d\/5/);
  expect(reply.key).toBeUndefined();
});

it("resolves an explicit order from one Gemini search and still gates checkout", async () => {
  const { send } = await chat();
  const search = {
    thoughtSignature: "c3R1Yg==",
    functionCall: {
      name: "search_restaurants",
      args: { query: "masala dosa" },
    },
  };
  const responses = [
    search,
    search,
    {
      thoughtSignature: "c3R1Yg==",
      functionCall: { name: "add_to_cart", args: { dish_id: "D2101" } },
    },
    { text: "Here are the available choices." },
  ];
  const provider = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => {
      const chunk = {
        candidates: [
          {
            content: { role: "model", parts: [responses.shift()] },
            finishReason: "STOP",
          },
        ],
      };
      return new Response("data: " + JSON.stringify(chunk) + "\n\n", {
        headers: { "Content-Type": "text/event-stream" },
      });
    });
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "stub");
  try {
    const first = await send("Order 10 masala dosa");
    expect(provider).toHaveBeenCalledTimes(1);
    expect(first.calls).toEqual([
      "view_cart",
      "search_restaurants",
      "add_to_cart",
      "preview_order",
    ]);
    expect(first.message).toContain("10 × Masala Dosa");
    const warning = await send("yes", first.key);
    expect(warning.key).toBeTruthy();
    expect(warning.key).not.toBe(first.key);
    expect((await send("yes", warning.key)).calls).not.toContain("place_order");
    const browse = await chat();
    const options = await browse.send("Show me masala dosa");
    expect(options.message).toContain("available choices");
    expect(options.calls).toEqual(["view_cart", "search_restaurants"]);
    expect(options.key).toBeUndefined();
  } finally {
    provider.mockRestore();
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  }
});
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
it("answers a dish missing from the city without calling the model", async () => {
  const { token } = await evaluation({
    city: "Pune",
    diet: "veg",
    allergens: [],
    budget: 5000,
  });
  const id = await bearer("Bearer " + token);
  users.push(id);
  const provider = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("Unexpected provider call"));
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "stub");
  try {
    let message = "";
    let fallback: unknown;
    const calls: string[] = [];
    const started = Date.now();
    await turn(id, { text: "order 10 paneer biryanis for the office" }, (e) => {
      if (e.fallback) fallback = e.fallback;
      if (typeof e.text === "string") message += e.text;
      if (e.trace) calls.push((e.trace as { name: string }).name);
    });
    expect(provider).not.toHaveBeenCalled();
    expect(fallback).toBeUndefined();
    expect(message).toContain("couldn’t find paneer biryani");
    expect(message).not.toContain("quick search");
    expect(calls).not.toContain("add_to_cart");
    expect(Date.now() - started).toBeLessThan(5000);
  } finally {
    provider.mockRestore();
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  }
});
it("still sends allergen conflicts to the model so the guardrail stays visible", async () => {
  const { send } = await chat();
  const provider = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("provider unavailable"));
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "stub");
  try {
    await send("order lemon rice");
    expect(provider).toHaveBeenCalled();
  } finally {
    provider.mockRestore();
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  }
});

it("explains the excluded peanut in Bengaluru lemon rice", async () => {
  const { send } = await chat();
  const { message, calls } = await send("order lemon rice");
  expect(message).toContain("Lemon Rice at Sweet Corner 85 lists peanut");
  expect(message).toMatch(/peanut\?$/);
  expect(calls).not.toContain("add_to_cart");
});
it("explains why chicken biryani is excluded for a vegetarian", async () => {
  const { send } = await chat(500, "Hyderabad");
  const { message, calls } = await send("order chicken biryani");
  expect(message).toMatch(/Chicken Biryani.* at .+ isn't vegetarian.*\?$/);
  expect(calls).not.toContain("add_to_cart");
});

it("abandons a stalled model step quickly instead of waiting for the whole deadline", async () => {
  const { send } = await chat();
  const agent = await import("../src/lib/genie/agent");
  expect(agent.STEP_STALL_MS).toBeLessThanOrEqual(10_000);
  const realSetTimeout = globalThis.setTimeout;
  // Run the stall watchdog at 50 ms so the test is fast; keep the 30 s deadline.
  const timers = vi
    .spyOn(globalThis, "setTimeout")
    .mockImplementation(((fn: () => void, ms?: number, ...a: unknown[]) =>
      realSetTimeout(
        fn,
        ms === agent.STEP_STALL_MS ? 50 : ms,
        ...a,
      )) as typeof setTimeout);
  const provider = vi.spyOn(globalThis, "fetch").mockImplementation(
    async (_, init) =>
      new Promise<Response>((_, reject) => {
        const signal = init?.signal;
        if (!signal || signal.aborted) reject(new Error("aborted"));
        else
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
      }),
  );
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "stub");
  const started = Date.now();
  try {
    const r = await send("order a masala dosa");
    expect(Date.now() - started).toBeLessThan(5000);
    expect(r.fallback).toBe("timeout");
    expect(r.message).toContain("Switched to quick search");
    expect(r.calls).toContain("preview_order");
  } finally {
    timers.mockRestore();
    provider.mockRestore();
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
  }
});
