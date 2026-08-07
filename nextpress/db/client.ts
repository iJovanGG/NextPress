import type { PgDatabase } from "drizzle-orm/pg-core";
import { drizzle, type PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Cached on globalThis, unconditionally: Turbopack and Node each evaluate this
// module once and share no module cache, so a gated write means two pools.
// Same hazard as the registries -- see registries/nextpressRegistries.ts.
declare global {
  var __NEXTPRESS_DB__: ReturnType<typeof createClient> | undefined;
  var __NEXTPRESS_SQL__: ReturnType<typeof postgres> | undefined;
}

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "[nextpress] DATABASE_URL is not set -- copy .env.example to .env.local"
    );
  }

  const sql = postgres(url, { max: 10 });
  globalThis.__NEXTPRESS_SQL__ = sql;

  return drizzle(sql, { schema });
}

export const db = globalThis.__NEXTPRESS_DB__ ?? createClient();

globalThis.__NEXTPRESS_DB__ = db;

// `db` or a transaction opened on it: a query taking one can join its caller's
// transaction, so two writes that must land together can.
export type DbExecutor = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

// The driver behind `db`, used only by the outbox's single wake-up listener, which holds one connection
// outside the pool for the process lifetime. Call it only behind the multi-instance flag.
export function rawSql(): ReturnType<typeof postgres> {
  const sql = globalThis.__NEXTPRESS_SQL__;
  if (!sql) throw new Error("[nextpress] the database client is not started");

  return sql;
}
