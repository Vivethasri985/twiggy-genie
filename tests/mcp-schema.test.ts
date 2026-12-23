import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import { expect, it } from "vitest";
import { tools } from "../src/lib/mcp/tools";

it("compiles every published MCP schema and preserves strict argument boundaries", () => {
  const validator = new AjvJsonSchemaValidator();
  expect(tools).toHaveLength(13);
  const schemas = new Map(
    tools.map((tool) => {
      if (!tool.outputSchema)
        throw Error("Missing output schema for " + tool.name);
      const output = validator.getValidator(tool.outputSchema);
      expect(
        output({
          error: {
            code: "VALIDATION_ERROR",
            message: "Unsupported field",
            details: { fields: ["budget"] },
            suggestion: "Correct budget before retrying.",
          },
        }).valid,
      ).toBe(true);
      expect(tool.inputSchema.additionalProperties).toBe(false);
      return [tool.name, validator.getValidator(tool.inputSchema)] as const;
    }),
  );
  const accepts = (name: string, args: object) =>
    schemas.get(name)?.(args).valid;
  const dish = { dish_id: "D0001" };
  expect(accepts("add_to_cart", dish)).toBe(true);
  expect(accepts("add_to_cart", { ...dish, quantity: 2 })).toBe(true);
  expect(
    accepts("add_to_cart", {
      ...dish,
      restaurant_id: "R001",
      quantity: "2",
      additional_items: [{ dish_id: "D0008", quantity: "1" }],
    }),
  ).toBe(true);
  expect(
    accepts("search_restaurants", {
      city: "Bengaluru",
      max_price: "300",
      max_eta_minutes: "30",
    }),
  ).toBe(true);
  expect(accepts("preview_order", { max_total: "300" })).toBe(true);
  expect(accepts("search_restaurants", { max_price: "1e3" })).toBe(false);
  expect(accepts("add_to_cart", { ...dish, allergens: ["egg"] })).toBe(false);
  expect(
    accepts("place_order", { confirmation_id: "cnf", confirmed: true }),
  ).toBe(false);
});
