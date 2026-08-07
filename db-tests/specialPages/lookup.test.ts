import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { newNode } from "NextPress/documents/tree";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const AUTHOR = "author";

const { createPage } = await import("NextPress/db/queries/pages");
const { addRoute } = await import("NextPress/db/queries/routes");
const { setSpecialType } = await import("NextPress/special-pages/assignSpecialPage");
const { getSpecialPage, getSpecialPageRoute, lookupSpecialPage } = await import(
  "NextPress/special-pages/lookupSpecialPage"
);
const { pages } = await import("NextPress/db/schema/pages");
const { testDb } = await import("../client");
const { eq } = await import("drizzle-orm");

// Records which view the lookup chose, so a test can check the choice.
function shown(name: string) {
  return lookupSpecialPage<Record<string, unknown>>(name, {
    page: (page) => ({ page }),
    defaultContent: (defaultContent) => ({ defaultContent }),
  });
}

async function page(title: string, status: "draft" | "published" = "published") {
  const created = await createPage({
    slug: title.toLowerCase(),
    title,
    content: [],
    authorId: AUTHOR,
    pageType: "page",
    status,
  });
  await addRoute(null, created.slug, "pageType:page", created.id);
  return created;
}

const defaultsDir = mkdtempSync(path.join(tmpdir(), "np-special-db-"));

beforeAll(() => {
  const cartDefault = path.join(defaultsDir, "cart.json");
  writeFileSync(cartDefault, JSON.stringify([newNode("core:heading")]));
  registerCorePageTypes();
  nextpressRegistries.specialPages.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: path.resolve(process.cwd(), "nextpress"),
    manifest: { name: CORE_KEY, specialPages: CORE_SPECIAL_PAGES },
  });
  nextpressRegistries.specialPages.register(
    testAddon("shop", {
      specialPages: [{ name: "cart", label: "Cart", defaultContent: { content: cartDefault } }],
    })
  );
});

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(async () => {
  nextpressRegistries.specialPages.unregisterAddon(CORE_KEY);
  nextpressRegistries.specialPages.unregisterAddon("plugin:shop");
  rmSync(defaultsDir, { recursive: true, force: true });
  await closeTestDb();
});

test("getSpecialPage returns the entry of the page that holds a registered name", async () => {
  const about = await page("About");
  await setSpecialType(about.id, "cart", testDb);

  expect(await getSpecialPage("cart")).toMatchObject({
    id: about.id,
    title: "About",
    specialType: "cart",
  });
});

test("both methods return null for an unregistered name, even when a page holds it", async () => {
  const about = await page("About");
  await testDb.update(pages).set({ specialType: "ghost" }).where(eq(pages.id, about.id));

  expect(await getSpecialPage("ghost")).toBeNull();
  expect(await getSpecialPageRoute("ghost")).toBeNull();
});

test("both methods return null when no page holds the type", async () => {
  await page("About");

  expect(await getSpecialPage("cart")).toBeNull();
  expect(await getSpecialPageRoute("cart")).toBeNull();
});

test("both methods return null when the holder is a draft", async () => {
  const draft = await page("Draft", "draft");
  await testDb.update(pages).set({ specialType: "cart" }).where(eq(pages.id, draft.id));

  expect(await getSpecialPage("cart")).toBeNull();
  expect(await getSpecialPageRoute("cart")).toBeNull();
});

test("a page with a fixed URL returns its moved route", async () => {
  const about = await page("About");
  await setSpecialType(about.id, "home", testDb);

  expect(await getSpecialPageRoute("home")).toBe("/");
});

test("a type without a static route returns the page's own route", async () => {
  const about = await page("About");
  await setSpecialType(about.id, "cart", testDb);

  expect(await getSpecialPageRoute("cart")).toBe("/about");
});

test("an assigned published page wins over the declared default", async () => {
  const about = await page("About");
  await setSpecialType(about.id, "cart", testDb);

  expect(await shown("cart")).toEqual({ page: expect.objectContaining({ id: about.id }) });
});

test("a draft holder leaves the declared default", async () => {
  const draft = await page("Draft", "draft");
  await testDb.update(pages).set({ specialType: "cart" }).where(eq(pages.id, draft.id));

  expect(await shown("cart")).toMatchObject({ defaultContent: { label: "Cart" } });
});
