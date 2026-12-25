import { it, expect } from "vitest";
import { mood } from "../src/lib/ui/mood";
it("derives all poses from actual state", () => {
  const base = {
    listening: false,
    busy: false,
    live: false,
    success: false,
    tickets: [],
  };
  expect(mood(base)).toBe("idle");
  for (const key of ["listening", "busy", "success", "live"] as const)
    expect(mood({ ...base, [key]: true })).toBe(
      {
        listening: "listening",
        busy: "thinking",
        success: "success",
        live: "tracking",
      }[key],
    );
  const start = { id: "x", name: "add_to_cart" };
  expect(mood({ ...base, busy: true, tickets: [start] })).toBe("searching");
  expect(
    mood({
      ...base,
      tickets: [
        {
          ...start,
          status: "DIET_CONFLICT",
          arguments: {},
          outcome: "blocked",
          ms: 1,
        },
      ],
    }),
  ).toBe("guardrail");
});
