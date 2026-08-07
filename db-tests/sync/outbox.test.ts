import { afterAll, beforeEach, expect, test, vi } from "vitest";
import postgres from "postgres";
import { closeTestDb, rawTestSql, truncateAll } from "../client";
import { testDatabaseUrl } from "../setup";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../../tests/helpers/testAddon";

// The listener connection stands in for the instance that drains; the pool of
// the test client stands in for the instance that writes.
const listener = postgres(testDatabaseUrl(), { max: 1 });

const world = vi.hoisted(() => ({ instance: "A", multi: true, rawSqlCalls: 0 }));

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
  rawSql: () => {
    world.rawSqlCalls += 1;
    return listener;
  },
}));
vi.mock("NextPress/sync/instanceId", () => ({ getInstanceId: () => world.instance }));
vi.mock("NextPress/config/runtime", () => ({ isMultiInstance: () => world.multi }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageRolePageElementPermissions: async () => true,
}));
vi.mock("NextPress/authorization/roles", () => ({
  getCurrentUserRole: async () => "admin",
}));

const permissions = vi.hoisted(() => ({
  failNext: false,
  // Set to hold the next load until `release` is called; `entered` resolves when it is held.
  hold: null as null | { entered: Promise<void>; release: () => void; enter: () => void; wait: Promise<void> },
}));
const loadSpy = vi.hoisted(() => ({ calls: 0 }));
vi.mock("NextPress/authorization/elementPermissions", async (importActual) => {
  const actual = await importActual<typeof import("NextPress/authorization/elementPermissions")>();
  return {
    loadElementPermissions: async () => {
      loadSpy.calls += 1;
      const hold = permissions.hold;
      if (hold) {
        permissions.hold = null;
        hold.enter();
        await hold.wait;
      }
      if (permissions.failNext) {
        permissions.failNext = false;
        throw new Error("database unavailable");
      }
      await actual.loadElementPermissions();
    },
  };
});

const { savePageElementPermissions } = await import(
  "../../app/cpanel/(panel)/users/roles/pageelementpermissions/actions"
);
const { recordElementPermissionsInvalidation } = await import(
  "NextPress/authorization/elementPermissionsNotify"
);

const GATED = "perm:gated";

// A fresh module per test: the drain keeps its position in module state.
async function freshOutbox() {
  vi.resetModules();
  return import("NextPress/sync/outbox");
}

function editorMaySee(): boolean {
  return nextpressRegistries.roles.canPlaceElement("perm:editor", GATED, ["admin"]);
}

// Instance A saves; the registry here is shared by both "instances", so it is
// emptied to show what the drain restores.
async function saveAsA() {
  world.instance = "A";
  await savePageElementPermissions("perm:editor", [GATED]);
  nextpressRegistries.roles.setElementPermissions([]);
}

beforeEach(async () => {
  await truncateAll();
  world.instance = "A";
  world.multi = true;
  world.rawSqlCalls = 0;
  permissions.failNext = false;
  permissions.hold = null;
  nextpressRegistries.roles.setElementPermissions([]);
  for (const owner of ["plugin:perm"]) {
    nextpressRegistries.roles.unregisterAddon(owner);
    nextpressRegistries.elements.unregisterAddon(owner);
  }
  const addon = testAddon("perm", {
    roles: [{ name: "perm:editor", capabilities: [] }],
    pageElements: [{ name: "gated", requiredRoles: ["admin"] }],
  });
  nextpressRegistries.roles.register(addon);
  nextpressRegistries.elements.register(addon);
});

afterAll(async () => {
  await Promise.all([closeTestDb(), listener.end()]);
});

test("a permission save on one instance changes the decision on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  await saveAsA();
  expect(editorMaySee()).toBe(false);

  world.instance = "B";
  await drainOutbox();

  expect(editorMaySee()).toBe(true);
});

test("an instance applies no event it wrote itself", async () => {
  const { drainOutbox } = await freshOutbox();
  await saveAsA();
  const before = loadSpy.calls;

  await drainOutbox();

  expect(loadSpy.calls).toBe(before);
  expect(editorMaySee()).toBe(false);
});

test("events apply in ID order", async () => {
  const { drainOutbox } = await freshOutbox();
  await saveAsA();
  await savePageElementPermissions("perm:editor", []);
  nextpressRegistries.roles.setElementPermissions([]);

  world.instance = "B";
  await drainOutbox();

  // The later save cleared the grant; applying the first last would restore it.
  expect(editorMaySee()).toBe(false);
});

test("a handler that throws stops the drain and the next drain applies the event", async () => {
  const { drainOutbox } = await freshOutbox();
  await saveAsA();
  world.instance = "B";
  permissions.failNext = true;

  await drainOutbox();
  expect(editorMaySee()).toBe(false);

  await drainOutbox();
  expect(editorMaySee()).toBe(true);
});

test("two parallel drains read once and then once more", async () => {
  const { drainOutbox } = await freshOutbox();
  await saveAsA();
  world.instance = "B";
  const before = loadSpy.calls;

  await Promise.all([drainOutbox(), drainOutbox()]);

  expect(loadSpy.calls - before).toBe(1);
});

test("a save that rolls back leaves no event", async () => {
  const { drainOutbox } = await freshOutbox();
  const { testDb } = await import("../client");
  await testDb
    .transaction(async (tx) => {
      await recordElementPermissionsInvalidation(tx);
      throw new Error("rolled back");
    })
    .catch(() => {});
  world.instance = "B";
  const before = loadSpy.calls;

  await drainOutbox();

  expect(loadSpy.calls).toBe(before);
});

test("a resync that overlaps a drain does not move the read position back", async () => {
  // No startOutbox, and this test stays above those that call it: their wake-up
  // listeners would drain on their own.
  const { pollOutbox, drainOutbox } = await freshOutbox();
  world.instance = "B";
  const { testDb } = await import("../client");
  const recordAsA = async () => {
    world.instance = "A";
    await testDb.transaction((tx) => recordElementPermissionsInvalidation(tx));
    world.instance = "B";
  };
  await recordAsA();

  let enter!: () => void;
  let release!: () => void;
  const entered = new Promise<void>((resolve) => (enter = resolve));
  const wait = new Promise<void>((resolve) => (release = resolve));
  permissions.hold = { entered, release, enter, wait };

  const before = loadSpy.calls;
  const polled = pollOutbox(Date.now() + 4 * 60_000);
  await entered;
  await recordAsA();
  const drained = drainOutbox();
  // Time for an unguarded drain to finish before the resync does.
  await new Promise((resolve) => setTimeout(resolve, 300));
  release();
  await Promise.all([polled, drained]);

  // One load for the resync and one for the event written during it; the
  // first event is covered by the resync.
  expect(loadSpy.calls - before).toBe(2);
});

test("a gap of more than 3 minutes makes the poll resync, and the drain continues from the newest event", async () => {
  const { startOutbox, pollOutbox, drainOutbox } = await freshOutbox();
  world.instance = "B";
  await startOutbox();
  await saveAsA();
  world.instance = "B";

  await pollOutbox(Date.now() + 4 * 60_000);
  expect(editorMaySee()).toBe(true);

  nextpressRegistries.roles.setElementPermissions([]);
  await drainOutbox();
  expect(editorMaySee()).toBe(false);
});

test("a poll inside the 3 minutes drains without a resync", async () => {
  const { startOutbox, pollOutbox } = await freshOutbox();
  world.instance = "B";
  await startOutbox();
  await rawTestSql`
    insert into page_element_role_permissions (element_id, allowed_roles)
    values (${GATED}, ${["perm:editor"]})
  `;

  await pollOutbox(Date.now() + 60_000);

  expect(editorMaySee()).toBe(false);
});

test("with a single instance a save writes no event and startOutbox does nothing", async () => {
  const { startOutbox, drainOutbox } = await freshOutbox();
  world.multi = false;
  await saveAsA();
  await startOutbox();
  world.multi = true;
  world.instance = "B";

  await drainOutbox();

  expect(editorMaySee()).toBe(false);
  expect(world.rawSqlCalls).toBe(0);
});

test("an event that commits after startOutbox reaches the instance", async () => {
  const { startOutbox } = await freshOutbox();
  world.instance = "B";
  await startOutbox();

  // A bare event: a full save would still be running when the wake-up arrives,
  // and the drain would then see the mocked instance as A.
  const { testDb } = await import("../client");
  world.instance = "A";
  await testDb.transaction((tx) => recordElementPermissionsInvalidation(tx));
  world.instance = "B";
  const afterSave = loadSpy.calls;

  await vi.waitFor(() => expect(loadSpy.calls).toBeGreaterThan(afterSave), { timeout: 3000 });
});
