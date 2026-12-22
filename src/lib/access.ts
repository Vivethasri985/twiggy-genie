import { createHash, randomBytes } from "node:crypto";
import { nanoid } from "nanoid";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../db";
import { apiToken, profile, user, throttle } from "../db/schema";
import { auth } from "./auth";
import {
  credentials,
  profileData,
  fail,
  Problem,
  type Tx,
} from "./commerce/rules";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export async function rate(key: string, max: number) {
  const minute = Math.floor(Date.now() / 60000);
  const [row] = await db
    .insert(throttle)
    .values({ key: digest(key), window: minute, hits: 1 })
    .onConflictDoUpdate({
      target: throttle.key,
      set: {
        window: minute,
        hits: sql`case when ${throttle.window} = ${minute} then ${throttle.hits}+1 else 1 end`,
      },
    })
    .returning();
  if (row.hits > max) fail("RATE_LIMITED");
}
export async function mint(
  tx: Tx,
  userId: string,
  evalUser = false,
  internal = false,
) {
  const token = "tg_" + randomBytes(32).toString("base64url");
  await tx.insert(apiToken).values({
    id: nanoid(),
    userId,
    tokenHash: digest(token),
    label: internal ? "genie-internal" : "mcp",
    expiresAt: internal
      ? new Date(Date.now() + 90000)
      : evalUser
        ? new Date(Date.now() + 86400000)
        : null,
  });
  return { token };
}
export async function evaluation(body: unknown) {
  const v = credentials.parse(body);
  return db.transaction(async (tx) => {
    const id = nanoid();
    await tx.insert(user).values({
      id,
      email: "eval-" + id + "@eval.twiggy.local",
      name: "Evaluator",
    });
    await tx.insert(profile).values(profileData(id, v));
    return mint(tx, id, true);
  });
}
export async function bearer(header: string | null) {
  const token = header?.match(/^Bearer (tg_[\w-]{43})$/i)?.[1];
  if (!token) fail("UNAUTHENTICATED");
  const [row] = await db
    .select()
    .from(apiToken)
    .where(
      and(
        eq(apiToken.tokenHash, digest(token)),
        isNull(apiToken.revokedAt),
        or(isNull(apiToken.expiresAt), gt(apiToken.expiresAt, new Date())),
      ),
    );
  if (!row) fail("UNAUTHENTICATED");
  if (!row.lastUsedAt || +row.lastUsedAt < Date.now() - 60000)
    await db
      .update(apiToken)
      .set({ lastUsedAt: new Date() })
      .where(
        and(
          eq(apiToken.id, row.id),
          sql`(${apiToken.lastUsedAt} is null or ${apiToken.lastUsedAt}<now()-interval '1 minute')`,
        ),
      );
  return row.userId;
}
export async function session(req: Request) {
  if (
    req.method !== "GET" &&
    req.headers.get("origin") !==
      new URL(process.env.BETTER_AUTH_URL || req.url).origin
  )
    fail("UNAUTHENTICATED");
  const s = await auth().api.getSession({ headers: req.headers });
  return s?.user.id ?? fail("UNAUTHENTICATED");
}
export async function respond(fn: () => Promise<unknown>) {
  try {
    return Response.json(await fn(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const p =
      e instanceof Problem
        ? e
        : e instanceof ZodError || e instanceof SyntaxError
          ? new Problem("VALIDATION_ERROR")
          : new Problem("INTERNAL_ERROR");
    const status =
      (
        {
          UNAUTHENTICATED: 401,
          NOT_FOUND: 404,
          RATE_LIMITED: 429,
          INTERNAL_ERROR: 500,
        } as Record<string, number>
      )[p.code] ?? 400;
    return Response.json(
      {
        error: {
          code: p.code,
          message: p.message,
          details: p.details,
          suggestion: p.suggestion,
        },
      },
      {
        status,
        headers: status === 401 ? { "WWW-Authenticate": "Bearer" } : {},
      },
    );
  }
}
