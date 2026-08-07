import { cpSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, testDb, truncateAll } from "../client";
import { createTempAddonRoot } from "./tempAddonRoot";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const addonRoot = createTempAddonRoot("activation");
const FIXTURES = path.join(import.meta.dirname, "fixtures");

const { activatePlugin } = await import("NextPress/addons/managers/addonManager");
const { addons } = await import("NextPress/db/schema/addons");
const { pageTypeRootTargetType } = await import("NextPress/routing/routeTypes");
const { routes } = await import("NextPress/db/schema/routes");
const { migrationsTableFor } = await import("NextPress/addons/managers/migrationManager");

function writeAddon(name: string, slug: string): void {
  const dir = addonRoot.writeManifest("plugin", name, {
    version: "1.0.0",
    migrations: "migrations",
    pageTypes: [{ name: "txpage", label: "Tx page", slug }],
  });
  cpSync(path.join(FIXTURES, "migrations-good"), path.join(dir, "migrations"), { recursive: true });
}

async function tableExists(schema: string, table: string): Promise<boolean> {
  const [row] = await rawTestSql`select to_regclass(${`"${schema}"."${table}"`}) as found`;
  return row.found !== null;
}

beforeAll(() => {
  writeAddon("txaddon", "txroot");
});

beforeEach(async () => {
  await truncateAll();
  await rawTestSql.unsafe(`
    drop table if exists migtest_good;
    drop table if exists drizzle."${migrationsTableFor("plugin", "txaddon")}";
  `);
});

afterAll(async () => {
  await closeTestDb();
  addonRoot.remove();
  vi.restoreAllMocks();
});

test("an activation that fails in the route save leaves the database as it was", async () => {
  // Another target of the root type holds the url, so the root route insert fails.
  await testDb.insert(routes).values({ slug: "txroot", targetType: pageTypeRootTargetType("txpage"), targetId: 99 });

  const result = await activatePlugin("txaddon");

  expect(result).toMatchObject({ ok: false });
  expect(await tableExists("public", "migtest_good")).toBe(false);
  expect(await tableExists("drizzle", migrationsTableFor("plugin", "txaddon"))).toBe(false);
  expect(await testDb.select().from(routes)).toHaveLength(1);
  expect(await testDb.select().from(addons)).toEqual([]);
});

test("a successful activation commits the migrations, the route and the active row", async () => {
  const result = await activatePlugin("txaddon");

  expect(result).toMatchObject({ ok: true });
  expect(await tableExists("public", "migtest_good")).toBe(true);
  expect(await tableExists("drizzle", migrationsTableFor("plugin", "txaddon"))).toBe(true);
  expect(await testDb.select().from(routes)).toHaveLength(1);
  expect(await testDb.select().from(addons)).toEqual([
    expect.objectContaining({ name: "txaddon", status: "active" }),
  ]);
});
