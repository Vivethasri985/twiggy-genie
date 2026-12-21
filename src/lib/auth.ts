import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db, schema } from "../db";
import { details, profileData } from "./commerce/rules";

function signup(body: unknown) {
  const parsed = details.safeParse((body as { profile?: unknown })?.profile);
  if (!parsed.success)
    throw new APIError("BAD_REQUEST", {
      message: "Provide a valid profile with diet and city",
    });
  return parsed.data;
}
function init() {
  return betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 10 },
    databaseHooks: {
      user: {
        create: {
          before: async (u, ctx) => {
            signup(ctx?.body);
            if (u.email.toLowerCase().endsWith("@eval.twiggy.local"))
              throw new APIError("BAD_REQUEST", {
                message: "Reserved email domain",
              });
          },
          after: async (u, ctx) => {
            await db
              .insert(schema.profile)
              .values(profileData(u.id, signup(ctx?.body)));
          },
        },
      },
    },
  });
}
let instance: ReturnType<typeof init> | undefined;
export function auth() {
  return (instance ??= init());
}
