import { nanoid } from "nanoid";
import { errorOutcome, detail, safeArgs, type Cart } from "./events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../../db";
import { POST as mcp } from "../../app/mcp/route";
import { mint } from "../access";
import { outputs } from "../mcp/tools";
import { Problem } from "../commerce/rules";
export type Emit = (event: Record<string, unknown>) => void;

// Run the public Streamable HTTP handler in process. No token travels to
// the browser, model provider, or any URL supplied by a request header.
export async function connect(id: string, emit: Emit) {
  const { token } = await db.transaction((tx) => mint(tx, id, false, true));
  const client = new Client({ name: "genie", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(
    new URL("http://localhost/mcp"),
    {
      requestInit: { headers: { Authorization: "Bearer " + token } },
      fetch: async (url, init) => mcp(new Request(url, init)),
    },
  );
  const close = async () => {
    await client.close().finally(async () => {
      const { createHash } = await import("node:crypto");
      await db
        .delete(schema.apiToken)
        .where(
          eq(
            schema.apiToken.tokenHash,
            createHash("sha256").update(token).digest("hex"),
          ),
        );
    });
  };
  try {
    await client.connect(transport);
  } catch (e) {
    await close();
    throw e;
  }
  type Restaurant = z.output<typeof outputs.get_menu>["restaurant"];
  const seen = new Map<
    string,
    {
      dish: Cart["items"][number]["dish"];
      restaurant: Pick<Restaurant, "id" | "name"> &
        Partial<Pick<Restaurant, "rating" | "is_open">>;
    }
  >();
  let matches: number | undefined;
  async function call<K extends keyof typeof outputs>(
    name: K,
    args: Record<string, unknown> = {},
  ): Promise<z.output<(typeof outputs)[K]>> {
    const id = nanoid();
    emit({ traceStart: { id, name } });
    const start = Date.now();
    const base = () => ({
      id,
      name,
      arguments: safeArgs(args),
      ms: Date.now() - start,
    });
    let finished = false;
    try {
      const result = await client.callTool({ name, arguments: args });
      if (result.isError) {
        const { error } = z
          .object({
            error: z.object({
              code: z.string(),
              message: z.string(),
              details: z.unknown().optional(),
              suggestion: z.string(),
            }),
          })
          .parse(result.structuredContent);
        const raw = error.details as Record<string, unknown> | undefined;
        const info = detail.safeParse({
          ...raw,
          budget: raw?.max_total ?? raw?.budget,
        });
        const fields = info.success ? info.data : {};
        if (fields.dish_id)
          fields.dish_name = seen.get(fields.dish_id)?.dish.name.slice(0, 80);
        finished = true;
        emit({
          trace: {
            ...base(),
            status: error.code,
            outcome: errorOutcome(error.code),
            detail: fields,
          },
        });
        throw new Problem(
          error.code,
          error.message,
          error.details,
          error.suggestion,
        );
      }
      const data = outputs[name].parse(result.structuredContent);
      if ("results" in data) {
        matches = data.results.reduce((a, r) => a + r.eligible_dish_count, 0);
        for (const r of data.results)
          for (const dish of r.matching_dishes)
            seen.set(dish.id, { dish, restaurant: r });
      }
      if ("dishes" in data)
        for (const dish of data.dishes)
          seen.set(dish.id, { dish, restaurant: data.restaurant });
      if ("cart" in data && data.cart.restaurant)
        for (const { dish } of data.cart.items)
          if (!seen.has(dish.id))
            seen.set(dish.id, { dish, restaurant: data.cart.restaurant });
      finished = true;
      emit({
        trace: {
          ...base(),
          outcome: "ok",
          status:
            "results" in data
              ? data.results.length +
                (data.results.length === 1 ? " restaurant" : " restaurants")
              : "OK",
        },
      });
      if ("cart" in data) emit({ cart: data.cart });
      return data as z.output<(typeof outputs)[K]>;
    } catch (error) {
      if (!finished)
        emit({
          trace: { ...base(), outcome: "failed", status: "INTERNAL_ERROR" },
        });
      throw error;
    }
  }
  return {
    call,
    close,
    seen,
    get matches() {
      return matches;
    },
  };
}
