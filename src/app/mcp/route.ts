import { randomUUID } from "node:crypto";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  InitializeRequestSchema,
  JSONRPCMessageSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { bearer } from "@/lib/access";
import { Problem } from "@/lib/commerce/rules";
import { tools, invoke } from "@/lib/mcp/tools";
import { confirm, reply } from "@/lib/mcp/forms";
export const maxDuration = 60;
async function handle(req: Request, userId: string) {
  const origin = req.headers.get("origin");
  if (
    origin &&
    origin !== new URL(process.env.BETTER_AUTH_URL || req.url).origin &&
    !process.env.MCP_ALLOWED_ORIGINS?.split(",").includes(origin)
  )
    return new Response(null, { status: 403 });
  if (req.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const body = await req.json().catch(() => null);
  const session = req.headers.get("mcp-session-id") ?? "";
  const forms = /^form-[a-f0-9-]{36}$/.test(session);
  if (forms) {
    const rpc = JSONRPCMessageSchema.safeParse(body);
    if (
      rpc.success &&
      !("method" in rpc.data) &&
      typeof rpc.data.id === "string"
    ) {
      await reply(
        userId,
        session,
        rpc.data.id,
        "result" in rpc.data ? rpc.data.result : null,
      );
      return new Response(null, { status: 202 });
    }
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  const server = new Server(
    { name: "twiggy-genie", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }, extra) => {
    const ask = forms
      ? async (message: string) => {
          const accepted = await confirm(
            transport,
            extra.requestId,
            userId,
            session,
            message,
            req.signal,
          );
          return (
            accepted &&
            (await bearer(req.headers.get("authorization"))) === userId
          );
        }
      : undefined;
    return invoke(userId, params.name, params.arguments ?? {}, ask);
  });
  await server.connect(transport);
  const res = await transport.handleRequest(req, { parsedBody: body });
  // Only clients advertising form elicitation need a correlation header.
  const init = InitializeRequestSchema.safeParse(body);
  const capability = init.success
    ? init.data.params.capabilities.elicitation
    : undefined;
  if (
    res.ok &&
    capability &&
    (capability.form || Object.keys(capability).length === 0)
  )
    res.headers.set("Mcp-Session-Id", "form-" + randomUUID());
  return res;
}
export async function POST(req: Request) {
  let userId: string;
  try {
    userId = await bearer(req.headers.get("authorization"));
  } catch (e) {
    if (e instanceof Problem && e.code === "UNAUTHENTICATED")
      return new Response(null, {
        status: 401,
        headers: { "WWW-Authenticate": "Bearer" },
      });
    throw e;
  }
  return handle(req, userId);
}
export const GET = POST;
export const DELETE = POST;
