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
  async function call<K extends keyof typeof outputs>(
    name: K,
    args: Record<string, unknown> = {},
  ): Promise<z.output<(typeof outputs)[K]>> {
    const start = Date.now();
    const result = await client.callTool({ name, arguments: args });
    const trace = {
      name,
      arguments: { ...args, confirmation_id: undefined },
      ms: Date.now() - start,
    };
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
      emit({ trace: { ...trace, status: error.code } });
      throw new Problem(
        error.code,
        error.message,
        error.details,
        error.suggestion,
      );
    }
    const data = outputs[name].parse(result.structuredContent);
    emit({
      trace: {
        ...trace,
        status: "results" in data ? data.results.length + " restaurants" : "OK",
      },
    });
    if ("cart" in data) emit({ cart: data.cart });
    return data as z.output<(typeof outputs)[K]>;
  }
  return { call, close };
}
