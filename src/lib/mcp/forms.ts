import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import {
  ElicitResultSchema,
  type RequestId,
} from "@modelcontextprotocol/sdk/types.js";
import type { WebStandardStreamableHTTPServerTransport as Transport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { db } from "../../db";
import { mcpPrompt as prompt } from "../../db/schema";

// The reply POST can reach a different serverless instance. Bind its single
// boolean answer to the authenticated user, negotiated session and random RPC ID.
export async function reply(
  userId: string,
  sessionId: string,
  id: string,
  result: unknown,
) {
  const parsed = ElicitResultSchema.safeParse(result);
  const accepted =
    parsed.success &&
    parsed.data.action === "accept" &&
    parsed.data.content?.confirm === true;
  await db
    .update(prompt)
    .set({ accepted })
    .where(
      and(
        eq(prompt.userId, userId),
        eq(prompt.sessionId, sessionId),
        eq(prompt.id, id),
        isNull(prompt.accepted),
        gt(prompt.expiresAt, new Date()),
      ),
    );
}
export async function confirm(
  transport: Transport,
  parent: RequestId,
  userId: string,
  sessionId: string,
  message: string,
  signal: AbortSignal,
) {
  const id = randomUUID(),
    expiresAt = new Date(Date.now() + 45000);
  const own = and(
    eq(prompt.id, id),
    eq(prompt.userId, userId),
    eq(prompt.sessionId, sessionId),
  );
  await db.delete(prompt).where(lt(prompt.expiresAt, new Date()));
  await db.insert(prompt).values({ id, userId, sessionId, expiresAt });
  try {
    await transport.send(
      {
        jsonrpc: "2.0",
        id,
        method: "elicitation/create",
        params: {
          message,
          requestedSchema: {
            type: "object",
            properties: {
              confirm: { type: "boolean", title: "Place this order?" },
            },
            required: ["confirm"],
          },
        },
      },
      { relatedRequestId: parent },
    );
    while (!signal.aborted && Date.now() < +expiresAt) {
      await delay(450);
      const [row] = await db.select().from(prompt).where(own);
      if (!row || signal.aborted || Date.now() >= +expiresAt) return false;
      if (row.accepted !== null) return row.accepted;
    }
    return false;
  } finally {
    await db.delete(prompt).where(own);
  }
}
