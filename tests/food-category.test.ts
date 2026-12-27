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

it("maps the photographed dishes and every category has all four images", async () => {
  const { existsSync, statSync } = await import("node:fs");
  const { foods } = await import("../src/lib/ui/food-category");
  for (const [name, food] of [
    ["Fruit Custard", "custard"],
    ["Chocolate Brownie (Large)", "brownie"],
    ["Pav Bhaji", "pavbhaji"],
    ["Vada Pav (Special)", "vadapav"],
    ["Pani Puri", "panipuri"],
    ["Aloo Paratha", "paratha"],
    ["Chilli Paneer (Combo)", "chillipaneer"],
    ["Veg Manchurian", "manchurian"],
  ])
    expect(category(name)).toBe(food);
  // No photo yet: these keep the illustration rather than a wrong picture.
  for (const name of [
    "Rasmalai",
    "Chole Bhature",
    "Rava Upma",
    "Paneer Butter Masala",
  ])
    expect(category(name)).toBe(
      name === "Paneer Butter Masala" ? "paneer" : null,
    );
  for (const food of Object.keys(foods))
    for (const size of ["640", "1280", "wide-640", "wide-1280"]) {
      const file = `public/food/${food}-${size}.webp`;
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size, file).toBeLessThanOrEqual(120_000);
    }
});
