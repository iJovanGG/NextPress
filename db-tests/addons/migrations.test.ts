import path from "node:path";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { migrateAddon, migrationsTableFor, testMigrations } = await import(
  "NextPress/addons/managers/migrationManager"
);

const FIXTURES = path.join(import.meta.dirname, "fixtures");

async function tableExists(schema: string, table: string): Promise<boolean> {
  const [row] = await rawTestSql`select to_regclass(${`"${schema}"."${table}"`}) as found`;
  return row.found !== null;
}

async function dropFixtures(): Promise<void> {
  await rawTestSql.unsafe(`
    drop table if exists migtest_good, migtest_bad;
    drop table if exists drizzle."${migrationsTableFor("plugin", "migtest")}";
  `);
}

afterEach(dropFixtures);
afterAll(closeTestDb);

test("the table name carries the type", () => {
  expect(migrationsTableFor("plugin", "blog")).toBe("__drizzle_migrations_plugin_blog");
  expect(migrationsTableFor("theme", "my-theme")).toBe("__drizzle_migrations_theme_my_theme");
});

test("testMigrations passes and changes nothing", async () => {
  const result = await testMigrations("plugin", "migtest", FIXTURES, "migrations-good");

  expect(result).toMatchObject({ status: "tested" });
  expect(await tableExists("public", "migtest_good")).toBe(false);
  expect(await tableExists("drizzle", migrationsTableFor("plugin", "migtest"))).toBe(false);
});

test("testMigrations reports the failing statement and changes nothing", async () => {
  const result = await testMigrations("plugin", "migtest", FIXTURES, "migrations-bad");

  expect(result).toMatchObject({ status: "failed" });
  expect(await tableExists("public", "migtest_bad")).toBe(false);
  expect(await tableExists("drizzle", migrationsTableFor("plugin", "migtest"))).toBe(false);
});

test("migrateAddon applies a passing migration", async () => {
  const result = await migrateAddon("plugin", "migtest", FIXTURES, "migrations-good");

  expect(result).toMatchObject({ status: "applied" });
  expect(await tableExists("public", "migtest_good")).toBe(true);
});

test("migrateAddon applies nothing when the dry run fails", async () => {
  const result = await migrateAddon("plugin", "migtest", FIXTURES, "migrations-bad");

  expect(result).toMatchObject({ status: "failed" });
  expect(await tableExists("public", "migtest_bad")).toBe(false);
  expect(await tableExists("drizzle", migrationsTableFor("plugin", "migtest"))).toBe(false);
});

test("two runs at once apply the migration once", async () => {
  const run = () => migrateAddon("plugin", "migtest", FIXTURES, "migrations-good");

  const results = await Promise.all([run(), run()]);

  expect(results.map((result) => result.status)).toEqual(["applied", "applied"]);
  const [row] = await rawTestSql.unsafe(
    `select count(*)::int as n from drizzle."${migrationsTableFor("plugin", "migtest")}"`
  );
  expect(row.n).toBe(1);
});

test("a path outside the addon folder is refused", async () => {
  const result = await migrateAddon("plugin", "migtest", FIXTURES, "../../outside");

  expect(result).toMatchObject({ status: "failed" });
});
