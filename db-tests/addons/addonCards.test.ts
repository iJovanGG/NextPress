import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { createTempAddonRoot } from "./tempAddonRoot";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const addonRoot = createTempAddonRoot("cards");

const { activatePlugin, deactivatePlugin, reloadPlugin } = await import(
  "NextPress/addons/managers/addonManager"
);
const { listPlugins } = await import("NextPress/addons/managers/listingManager");
const { addons } = await import("NextPress/db/schema/addons");

type Status = "active" | "inactive";

function writeFolder(name: string, version: string): void {
  addonRoot.writeManifest("plugin", name, { version, label: `${name} ${version}` });
}

async function shippedRow(name: string, version: string, status: Status): Promise<void> {
  await testDb.insert(addons).values({ name, type: "plugin", version, status });
}

async function uploadedRow(name: string, version: string, status: Status = "inactive"): Promise<void> {
  await testDb.insert(addons).values({
    name,
    type: "plugin",
    version,
    status,
    nameLabel: `${name} ${version}`,
    sha: "x".repeat(64),
    downloadLocation: `plugin/${name}/${version}.zip`,
  });
}

async function listingOf(name: string) {
  const matching = (await listPlugins()).filter((listing) => listing.name === name);
  expect(matching).toHaveLength(1);
  return matching[0];
}

async function statusOfVersion(name: string, version: string): Promise<string | undefined> {
  const rows = await testDb.select().from(addons);
  return rows.find((row) => row.name === name && row.version === version)?.status;
}

beforeEach(async () => {
  await truncateAll();
  addonRoot.clear();
});

afterAll(async () => {
  await closeTestDb();
  addonRoot.remove();
  vi.restoreAllMocks();
});

test("active at the highest version keeps the current buttons", async () => {
  writeFolder("alpha", "1.0.0");
  await shippedRow("alpha", "1.0.0", "active");
  await uploadedRow("alpha", "0.9.0");

  expect(await listingOf("alpha")).toMatchObject({ version: "1.0.0", status: "active", offer: undefined });
});

test("active with a higher uploaded version offers the update", async () => {
  writeFolder("alpha", "1.0.0");
  await shippedRow("alpha", "1.0.0", "active");
  await uploadedRow("alpha", "1.1.0");

  expect(await listingOf("alpha")).toMatchObject({
    version: "1.0.0",
    status: "active",
    offer: { version: "1.1.0" },
  });
});

test("inactive with the highest version on disk offers nothing", async () => {
  writeFolder("alpha", "1.0.0");
  await uploadedRow("alpha", "1.0.0");

  expect(await listingOf("alpha")).toMatchObject({ version: "1.0.0", status: "inactive", offer: undefined });
});

test("inactive with the highest version off disk offers the install", async () => {
  writeFolder("alpha", "1.0.0");
  await shippedRow("alpha", "1.0.0", "inactive");
  await uploadedRow("alpha", "1.2.0");
  await uploadedRow("alpha", "1.1.0");

  expect(await listingOf("alpha")).toMatchObject({
    version: "1.2.0",
    status: "inactive",
    nameLabel: "alpha 1.2.0",
    offer: { version: "1.2.0" },
  });
});

test("an addon with no folder is one listing offering the install", async () => {
  await uploadedRow("beta", "1.0.0");

  expect(await listingOf("beta")).toMatchObject({
    version: "1.0.0",
    status: "inactive",
    offer: { version: "1.0.0" },
  });
});

test("versions compare in semver order, a prerelease below its release", async () => {
  writeFolder("alpha", "1.0.0");
  await shippedRow("alpha", "1.0.0", "inactive");
  await uploadedRow("alpha", "1.10.0");
  await uploadedRow("alpha", "1.9.0");
  await uploadedRow("alpha", "1.10.0-beta.1");

  expect((await listingOf("alpha")).offer).toEqual({ version: "1.10.0" });
});

test("a prerelease is above the release before it", async () => {
  writeFolder("alpha", "1.0.0");
  await shippedRow("alpha", "1.0.0", "active");
  await uploadedRow("alpha", "1.1.0-rc.1");

  expect((await listingOf("alpha")).offer).toEqual({ version: "1.1.0-rc.1" });
});

test("the shipped row is ignored while an uploaded row is active", async () => {
  writeFolder("alpha", "2.0.0");
  await shippedRow("alpha", "1.0.0", "inactive");
  await uploadedRow("alpha", "2.0.0", "active");

  expect(await listingOf("alpha")).toMatchObject({ version: "2.0.0", status: "active", offer: undefined });
});

test("activate, reload and deactivate act on the uploaded version on disk", async () => {
  writeFolder("alpha", "2.0.0");
  await shippedRow("alpha", "1.0.0", "inactive");
  await uploadedRow("alpha", "2.0.0");

  expect(await activatePlugin("alpha")).toMatchObject({ ok: true });
  expect(await statusOfVersion("alpha", "2.0.0")).toBe("active");
  expect(await statusOfVersion("alpha", "1.0.0")).toBe("inactive");

  expect(await reloadPlugin("alpha")).toMatchObject({ ok: true });
  expect(await statusOfVersion("alpha", "2.0.0")).toBe("active");

  expect(await deactivatePlugin("alpha")).toMatchObject({ ok: true });
  expect(await statusOfVersion("alpha", "2.0.0")).toBe("inactive");
});
