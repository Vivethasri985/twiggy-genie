import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * postgres-js works against Neon (use the *pooled* connection string on Vercel)
 * and against a local Postgres for development and tests. It also supports real
 * interactive transactions, which the confirmation flow relies on.
 */
const globalForDb = globalThis as unknown as {
  pg?: ReturnType<typeof postgres>;
};

function client() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!globalForDb.pg) {
    globalForDb.pg = postgres(url, {
      max: process.env.VERCEL ? 1 : 10,
      prepare: false,
    });
  }
  return globalForDb.pg;
}

function connect() {
  return drizzle({ client: client(), schema });
}
type Connection = ReturnType<typeof connect>;
let connection: Connection | undefined;
// Route discovery during next build must not require a production secret.
export const db = new Proxy({} as Connection, {
  get(_, key) {
    return Reflect.get((connection ??= connect()), key);
  },
});
export type DB = typeof db;
export { schema };
