import { auth } from "@/lib/auth";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { profile, cart, user } from "@/db/schema";
import { respond, session } from "@/lib/access";
import { details, profileData } from "@/lib/commerce/rules";
import { save } from "@/lib/commerce";
export function GET(req: Request) {
  return respond(async () => {
    const current = await auth().api.getSession({ headers: req.headers });
    if (!current) return { signedIn: false };
    const id = current.user.id;
    const [row] = await db
      .select({ profile, name: user.name })
      .from(profile)
      .innerJoin(user, eq(user.id, profile.userId))
      .where(eq(profile.userId, id));
    return {
      ...row.profile,
      initial: Array.from(row.name.trim())[0]?.toUpperCase(),
    };
  });
}
export function PUT(req: Request) {
  return respond(async () => {
    const id = await session(req),
      v = details.parse(await req.json());
    return db.transaction(async (tx) => {
      const [updated] = await tx
        .update(profile)
        .set({ ...profileData(id, v), updatedAt: new Date() })
        .where(eq(profile.userId, id))
        .returning();
      const [c] = await tx.select().from(cart).where(eq(cart.userId, id));
      if (c) await save(tx, c, null, new Map());
      return updated;
    });
  });
}
