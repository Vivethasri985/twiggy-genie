import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const base = new URL(process.argv[2] ?? "http://localhost:3000");
const url = new URL("/mcp", base);
async function check(forms: boolean) {
  const tokenResponse = await fetch(new URL("/api/eval/token", base), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      city: "Bengaluru",
      diet: "veg",
      allergens: ["peanut"],
      budget: 500,
    }),
  });
  assert.equal(tokenResponse.status, 200);
  const { token } = await tokenResponse.json();
  const client = new Client(
    { name: "twiggy-smoke", version: "1.0.0" },
    { capabilities: forms ? { elicitation: { form: {} } } : {} },
  );
  let prompts = 0;
  if (forms)
    client.setRequestHandler(ElicitRequestSchema, async (request) => {
      assert.match(request.params.message, /₹2720/);
      prompts++;
      return prompts === 1
        ? { action: "decline" as const }
        : { action: "accept" as const, content: { confirm: true } };
    });
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: "Bearer " + token } },
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.equal(tools.length, 13);
    assert(tools.every((t) => t.inputSchema && t.outputSchema));
    for (const [name, field] of [
      ["add_to_cart", "restaurant_id"],
      ["search_restaurants", "city"],
    ]) {
      const schema = tools.find((t) => t.name === name)?.inputSchema;
      assert(schema?.properties?.[field]);
      assert.equal(schema.additionalProperties, false);
      assert(!schema.required?.includes(field));
    }
    const call = async (
      name: string,
      args: Record<string, unknown> = {},
      code?: string,
    ) => {
      const result = await client.callTool({ name, arguments: args });
      if (code) {
        assert.equal(result.isError, true);
        const err = z
          .object({
            error: z.object({
              code: z.literal(code),
              suggestion: z.string().min(1),
            }),
          })
          .parse(result.structuredContent);
        return err;
      }
      assert(!result.isError, JSON.stringify(result.content));
      assert(result.structuredContent);
      return result.structuredContent;
    };
    await call("add_to_cart", { dish_id: "D0002" }, "DIET_CONFLICT");
    await call("place_order", {}, "VALIDATION_ERROR");
    const invalid = await call(
      "add_to_cart",
      { dish_id: "D2114", budget: 1 },
      "VALIDATION_ERROR",
    );
    assert.match(JSON.stringify(invalid), /budget/);
    await call("search_restaurants", { max_price: "1e3" }, "VALIDATION_ERROR");
    await call(
      "place_order",
      { confirmation_id: "fake" },
      "CONFIRMATION_INVALID",
    );
    const search = await call("search_restaurants", {
      query: "spicy",
      city: "Mumbai",
      max_eta_minutes: "30",
      max_price: "300",
    });
    assert.match(JSON.stringify(search), /D2114/);
    await call("get_menu", { restaurant_id: "R085" });
    await call("add_to_cart", { dish_id: "D2114", restaurant_id: "R001" });
    await call("update_cart_item", { dish_id: "D2114", quantity: "2" });
    await call(
      "replace_cart_item",
      { old_dish_id: "D2114", new_dish_id: "D0001" },
      "CART_RESTAURANT_MISMATCH",
    );
    await call("remove_from_cart", { dish_id: "D2114" });
    await call("clear_cart");
    await call("add_to_cart", { dish_id: "D2114", quantity: 10 });
    await call("view_cart");
    const preview = await call("preview_order");
    const args = z
      .object({
        confirmation_id: z.string(),
        required_confirmations: z.array(z.string()),
      })
      .parse(preview);
    const place = {
      confirmation_id: args.confirmation_id,
      acknowledge: args.required_confirmations,
    };
    await call(
      "place_order",
      place,
      forms ? "CONFIRMATION_DECLINED" : "CONFIRMATION_REQUIRED",
    );
    const placed = await call(
      "place_order",
      forms ? { confirmation_id: args.confirmation_id } : place,
    );
    assert.equal(prompts, forms ? 2 : 0);
    const order_id = z
      .object({ order: z.object({ id: z.string() }) })
      .parse(placed).order.id;
    await call("place_order", place, "CONFIRMATION_USED");
    await call("track_order", { order_id });
    await call("list_orders");
    await call("cancel_order", { order_id });
    console.log(
      forms ? "Form decline and accept passed" : "Two-stage fallback passed",
    );
  } finally {
    await client.close();
  }
}
async function main() {
  for (const headers of [
    new Headers(),
    new Headers({ Authorization: "Bearer invalid" }),
  ]) {
    const r = await fetch(url, { method: "POST", headers });
    assert.equal(r.status, 401);
    assert.equal(r.headers.get("www-authenticate"), "Bearer");
  }
  await check(false);
  await check(true);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
