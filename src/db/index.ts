import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * postgres-js works against Neon (use the *pooled* connection string on Vercel)
 * and against a local Postgres for development and tests. It also supports real
 * interactive transactions, which the confirmation flow relies on.
 */
const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres> };

function client() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!globalForDb.pg) {
    globalForDb.pg = postgres(url, { max: process.env.VERCEL ? 1 : 10, prepare: false });
  }
  return globalForDb.pg;
}

export const db = drizzle({ client: client(), schema });
export type DB = typeof db;
export { schema };
