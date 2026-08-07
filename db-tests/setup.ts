import { execFileSync } from "node:child_process";
import postgres from "postgres";

// Creates and migrates the test database once per run. A separate database on
// the same server as development: the schema is identical, so a query proved
// here is proved against what ships, and nothing here can touch dev data.

export const TEST_DATABASE = "nextpress_test";

// Derived from DATABASE_URL rather than configured separately, so there is one
// place to point at a server and no second credential to drift.
export function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "[nextpress] DATABASE_URL is not set -- copy .env.example to .env.local"
    );
  }

  const parsed = new URL(url);
  parsed.pathname = `/${TEST_DATABASE}`;

  return parsed.toString();
}

export default async function globalSetup(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("[nextpress] DATABASE_URL is not set");
  }

  // CREATE DATABASE cannot run inside a transaction or against the database
  // being created, so this connects to the server's default one.
  const admin = new URL(url);
  admin.pathname = "/postgres";

  const sql = postgres(admin.toString(), { max: 1 });

  try {
    const [existing] = await sql`
      select 1 from pg_database where datname = ${TEST_DATABASE}
    `;

    if (!existing) {
      // Identifiers cannot be bound; the name is a constant above, not input.
      await sql.unsafe(`create database ${TEST_DATABASE}`);
    }
  } finally {
    await sql.end();
  }

  // The same migrations the application runs, so a test cannot pass against a
  // schema that does not exist anywhere else.
  execFileSync(
    "npx",
    ["drizzle-kit", "migrate", "--config", "drizzle.config.ts"],
    {
      stdio: "inherit",
      shell: true,
      env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    }
  );
}
