import { and, eq, isNull, or, gt, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { apiToken as t } from "@/db/schema";
import { mint, respond, session } from "@/lib/access";
export function GET(req: Request) {
  return respond(async () =>
    db
      .select({ id: t.id, created: t.createdAt, lastUsed: t.lastUsedAt })
      .from(t)
      .where(
        and(
          eq(t.userId, await session(req)),
          isNull(t.revokedAt),
          ne(t.label, "genie-internal"),
          or(isNull(t.expiresAt), gt(t.expiresAt, new Date())),
        ),
      ),
  );
}
export function POST(req: Request) {
  return respond(async () => {
    const id = await session(req);
    return db.transaction((tx) => mint(tx, id));
  });
}
export function DELETE(req: Request) {
  return respond(async () => {
    const user = await session(req),
      { id } = z.strictObject({ id: z.string() }).parse(await req.json());
    await db
      .update(t)
      .set({ revokedAt: new Date() })
      .where(and(eq(t.userId, user), eq(t.id, id)));
    return { ok: true };
  });
}
