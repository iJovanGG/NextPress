import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import path from "node:path";
import { eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: AUTHOR }),
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserCreatePageOfType: async () => ({ canPublish: true }),
  canCurrentUserEditPage: async () => ({ canPublish: true }),
  canCurrentUserPurgePage: async () => true,
  canCurrentUserDeletePage: async () => true,
  canCurrentUserUseBuilder: async () => true,
}));

const AUTHOR = "author";
const LOGIN_DEFAULT = "nextpress/special-pages/defaults/login.json";
const REFUSAL = {
  ok: false,
  error: "This page is the Cart page. Assign another page first.",
};

const { savePage } = await import("NextPress/page-builder/actions");
const { draftPages, trashPages, purgePages, restorePages } = await import("../../app/cpanel/(panel)/pages/deleteActions");
const { setSpecialType } = await import("NextPress/special-pages/assignSpecialPage");
const { findPageById } = await import("NextPress/db/queries/pages");
const { pages } = await import("NextPress/db/schema/pages");

// "cart" has no registered default; "wishlist" has one.
function registerShop() {
  nextpressRegistries.specialPages.register(
    testAddon("shop", {
      specialPages: [
        { name: "cart", label: "Cart" },
        { name: "wishlist", label: "Wishlist", defaultContent: { content: path.resolve(LOGIN_DEFAULT) } },
      ],
    })
  );
}

async function specialPage(name = "cart") {
  const saved = await savePage({ content: [], title: "Basket", slug: "basket", status: "published" });
  if (!saved.ok) throw new Error(saved.error);
  await setSpecialType(saved.page.id, name, testDb);
  return saved.page;
}

function save(page: { id: number }, status: "draft" | "published") {
  return savePage({ id: page.id, content: [], title: "Basket", slug: "basket", status });
}

beforeAll(() => {
  nextpressRegistries.pageTypes.register(
    testAddon("core", { pageTypes: [{ name: "page" }], pageOptionGroups: [], pageOptions: [] })
  );
  registerShop();
});

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(async () => {
  nextpressRegistries.pageTypes.unregisterAddon("plugin:core");
  nextpressRegistries.specialPages.unregisterAddon("plugin:shop");
  await closeTestDb();
});

test("trashPages refuses a page that holds a registered special type", async () => {
  const basket = await specialPage();

  expect(await trashPages([basket.id])).toEqual({
    ok: false,
    error: `"Basket": ${REFUSAL.error} No page was changed.`,
  });
  expect((await findPageById(basket.id))?.status).toBe("published");
});

test("a purge refuses a trashed page whose special type is registered again", async () => {
  const basket = await specialPage();
  nextpressRegistries.specialPages.unregisterAddon("plugin:shop");
  await trashPages([basket.id]);
  registerShop();

  expect(await purgePages([basket.id])).toEqual({
    ok: false,
    error: `"Basket": ${REFUSAL.error} No page was changed.`,
  });
  expect((await findPageById(basket.id))?.status).toBe("trash");
});

test("a save to draft is refused for a special page", async () => {
  const basket = await specialPage();

  expect(await save(basket, "draft")).toEqual(REFUSAL);
  expect((await findPageById(basket.id))?.status).toBe("published");
});

test("a published save of a special page still works", async () => {
  const basket = await specialPage();

  expect((await save(basket, "published")).ok).toBe(true);
});

test("a page whose special type is not registered can be unpublished and trashed", async () => {
  const basket = await specialPage();
  nextpressRegistries.specialPages.unregisterAddon("plugin:shop");

  try {
    expect((await save(basket, "draft")).ok).toBe(true);
    expect(await trashPages([basket.id])).toEqual({ ok: true });
  } finally {
    registerShop();
  }
});

test("a trash clears a type with a registered default, and a restore does not give it back", async () => {
  const basket = await specialPage("wishlist");

  expect(await trashPages([basket.id])).toEqual({ ok: true });
  expect(await findPageById(basket.id)).toMatchObject({ status: "trash" });
  expect((await findPageById(basket.id))?.specialType).toBeUndefined();

  expect(await restorePages([basket.id])).toEqual({ ok: true });
  expect((await findPageById(basket.id))?.specialType).toBeUndefined();
});

test("a purge clears a type with a registered default", async () => {
  const basket = await specialPage("wishlist");
  await testDb.update(pages).set({ status: "trash" }).where(eq(pages.id, basket.id));

  expect(await purgePages([basket.id])).toEqual({ ok: true });
  expect(await findPageById(basket.id)).toBeUndefined();
});

test("an unpublish clears a type with a registered default", async () => {
  const basket = await specialPage("wishlist");

  expect((await save(basket, "draft")).ok).toBe(true);
  expect((await findPageById(basket.id))?.specialType).toBeUndefined();
});

test("draftPages refuses a special page and changes no page", async () => {
  const basket = await specialPage();
  const other = await savePage({ content: [], title: "Other", slug: "other", status: "published" });
  if (!other.ok) throw new Error(other.error);

  expect(await draftPages([other.page.id, basket.id])).toEqual({
    ok: false,
    error: `"Basket": ${REFUSAL.error} No page was changed.`,
  });
  expect((await findPageById(other.page.id))?.status).toBe("published");
  expect((await findPageById(basket.id))?.status).toBe("published");
});

test("draftPages clears a type with a registered default", async () => {
  const basket = await specialPage("wishlist");

  expect(await draftPages([basket.id])).toEqual({ ok: true });
  expect(await findPageById(basket.id)).toMatchObject({ status: "draft" });
  expect((await findPageById(basket.id))?.specialType).toBeUndefined();
});

test("trashPages trashes no page when one page in the list is a special page", async () => {
  const basket = await specialPage();
  const other = await savePage({ content: [], title: "Other", slug: "other", status: "published" });
  if (!other.ok) throw new Error(other.error);

  expect(await trashPages([other.page.id, basket.id])).toEqual({
    ok: false,
    error: `"Basket": ${REFUSAL.error} No page was changed.`,
  });
  expect((await findPageById(other.page.id))?.status).toBe("published");
});
