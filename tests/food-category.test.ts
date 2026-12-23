import { it, expect } from "vitest";
import dishes from "../data/dishes.json";
import { category } from "../src/lib/ui/food-category";
it("maps known dishes and falls back for unsupported foods", () => {
  expect(category(dishes.find((d) => d.id === "D2114")!.name)).toBe("dosa");
  expect(category(dishes.find((d) => d.id === "D2103")!.name)).toBe("rice");
  expect(category("unknown")).toBeNull();
  let seed = 121;
  expect(
    Array.from({ length: 50 }, () => {
      seed = (seed * 16807) % 2147483647;
      const d = dishes[seed % dishes.length];
      return d.name + " → " + category(d.name);
    }),
  ).toMatchSnapshot();
});
