import { describe, expect, it } from "vitest";
import { interpret, localIntent } from "@/lib/genie/intent";
import { formatReply } from "@/lib/ui/currency";

describe("quick search keeps only the dish words", () => {
  it.each([
    ["Add lemon rice to my cart", "lemon rice"],
    ["add paneer tikka to the tray", "paneer tikka"],
    ["Order 2 masala dosa", "masala dosa"],
    ["best biryani under 300", "biryani"],
    ["Something spicy with paneer under 300", "paneer"],
  ])("%s", (text, query) => {
    expect(localIntent(text).query).toBe(query);
  });

  it("asks rather than searching for 'pick best'", () => {
    expect(localIntent("Pick the best one for me")).toMatchObject({
      action: "clarify",
      query: "",
    });
  });
});

describe("Hinglish sweets", () => {
  it("reads meetha as dessert, keeps the budget, leaves 'sweet' names alone", () => {
    expect(interpret("Kuch meetha, 150 ke andar")).toMatchObject({
      query: "dessert",
      budget: 150,
    });
    expect(interpret("Sweet Corner 85 dosa").query).toContain("sweet");
  });
});

describe("replies are plain text", () => {
  it("drops Markdown bold and headings but keeps maths and prices", () => {
    expect(
      formatReply(
        "**Dosa Co 25**\n## Picks\n3. Kadai Paneer · ₹272\n2 * 3 = 6",
      ),
    ).toBe("Dosa Co 25\nPicks\n3. Kadai Paneer · ₹272\n2 * 3 = 6");
  });
});
