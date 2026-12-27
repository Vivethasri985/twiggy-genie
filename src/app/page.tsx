import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { profile } from "@/db/schema";
import { eq } from "drizzle-orm";
import Kitchen from "./Kitchen";
import "./genie.css";

// Resolve the session before first paint so guests and diners receive the correct HTML.
export const instant = false;

export default async function Home() {
  const requestHeaders = await headers();
  const session = await auth().api.getSession({ headers: requestHeaders });
  if (!session) {
    const host = requestHeaders.get("host");
    const scheme = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host ?? "")
      ? "http"
      : "https";
    const base =
      process.env.NEXT_PUBLIC_SITE_URL || (host && scheme + "://" + host);
    if (!base) throw new Error("Missing site URL");
    return (
      <Kitchen account={null} endpoint={new URL("/mcp", base).href}>
        <h1>
          Talk to Genie.
          <br />
          See what happens.
          <br />
          <em>Order with confidence.</em>
        </h1>
        <p>
          Tell Genie what you&apos;re craving, your budget and when you want it,
          in English or Hinglish. It shows every check it makes, explains every
          pick, and never places an order without you.
        </p>
      </Kitchen>
    );
  }
  const [row] = await db
    .select({
      city: profile.city,
      diet: profile.diet,
      allergens: profile.allergens,
      budget: profile.budget,
      addressLine: profile.addressLine,
    })
    .from(profile)
    .where(eq(profile.userId, session.user.id));
  if (!row) throw new Error("Missing ordering profile");
  return (
    <Kitchen
      key={session.user.id}
      account={{
        ...row,
        initial: Array.from(session.user.name.trim())[0]?.toUpperCase(),
      }}
    />
  );
}
