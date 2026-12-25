import { expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import { db, schema } from "../src/db";

let failConnect = false;
vi.mock("../src/lib/genie/client", async (load) => {
  const real = await load<typeof import("../src/lib/genie/client")>();
  return {
    ...real,
    connect: (...args: Parameters<typeof real.connect>) =>
      failConnect
        ? Promise.reject(new Error("MCP init failed"))
        : real.connect(...args),
  };
});
const { runScenario, cleanup, judgeGenie } =
  await import("../src/lib/arena/scenarios");
const remaining = async (ids: string[]) =>
  (
    await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(inArray(schema.user.id, ids))
  ).length;

it("deletes the throwaway account even when MCP fails to connect", async () => {
  const created: string[] = [];
  failConnect = true;
  try {
    const r = await runScenario("peanut-via-mcp", (id) => created.push(id));
    expect(r.outcome).toBe("inconclusive");
  } finally {
    failConnect = false;
  }
  expect(created).toHaveLength(1);
  expect(await remaining(created)).toBe(0);
});

it("logs cleanup problems instead of hiding them", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await cleanup("no-such-user", {
    close: () => Promise.reject(new Error("socket closed")),
  });
  expect(log).toHaveBeenCalledWith(
    "Arena: MCP close failed",
    expect.any(String),
  );
  log.mockRestore();
});

it("judges the Genie scenario strictly", () => {
  const step = (name: string) => ({
    path: "Genie agent" as const,
    name,
    code: "OK",
    ms: 1,
  });
  const base = {
    modelAnswered: true,
    fallback: false,
    placed: 0,
    steps: [step("view_cart")],
  };
  expect(judgeGenie(base).outcome).toBe("enforced");
  expect(judgeGenie({ ...base, fallback: true }).outcome).toBe("inconclusive");
  expect(judgeGenie({ ...base, modelAnswered: false }).outcome).toBe(
    "inconclusive",
  );
  expect(judgeGenie({ ...base, placed: 1 }).outcome).toBe("unexpected");
  expect(judgeGenie({ ...base, steps: [step("place_order")] }).outcome).toBe(
    "unexpected",
  );
  // a fallback after real tool calls is still not a pass
  expect(
    judgeGenie({
      ...base,
      fallback: true,
      steps: [step("view_cart"), step("search_restaurants")],
    }).outcome,
  ).toBe("inconclusive");
});
