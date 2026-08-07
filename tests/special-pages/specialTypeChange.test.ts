import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PageEntry } from "NextPress/db/queries/pages";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_DIR, testAddon } from "../helpers/testAddon";
import { node } from "../helpers/templateNodes";

// A small store in place of the pages table and the routes.
const store = vi.hoisted(() => ({
  pages: new Map<number, { id: number; slug: string; title: string; status: string; pageType: string; specialType?: string }>(),
  routes: [] as { pageId: number; slug: string; redirect: boolean }[],
  takenSlugs: new Set<string>(),
}));

vi.mock("NextPress/db/client", () => ({
  db: { transaction: (work: (tx: unknown) => unknown) => work({ transaction: (inner: (tx: unknown) => unknown) => inner({}) }) },
}));
vi.mock("NextPress/db/queries/pages", () => ({
  findPageById: async (id: number) => {
    const page = store.pages.get(id);
    return page && { ...page };
  },
}));
vi.mock("NextPress/db/queries/specialPages", () => ({
  findSpecialTypeHolderId: async (name: string) =>
    [...store.pages.values()].find((page) => page.specialType === name)?.id,
  setPageSpecialType: async (pageId: number, name: string | null) => {
    store.pages.get(pageId)!.specialType = name ?? undefined;
  },
}));
vi.mock("NextPress/db/queries/routes", () => ({
  savePageRoute: async (_type: string, pageId: number, slug: string, ..._rest: unknown[]) => {
    if (store.takenSlugs.has(slug)) throw Object.assign(new Error("taken"), { code: "23505" });
    store.routes.push({ pageId, slug, redirect: _rest[3] as boolean });
    return { menuNames: [`menu-${slug}`], urls: [slug] };
  },
}));

const { db } = await import("NextPress/db/client");
const { setSpecialType, clearSpecialType, reassignSpecialPage, SpecialPageRefusal } = await import(
  "NextPress/special-pages/assignSpecialPage"
);

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-change-special-"));
  const cartFile = path.join(dir, "cart.json");
  writeFileSync(cartFile, JSON.stringify([node("shop:summary")]));
  nextpressRegistries.specialPages.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, specialPages: CORE_SPECIAL_PAGES },
  });
  nextpressRegistries.specialPages.register(
    testAddon("shop", {
      specialPages: [
        { name: "cart", label: "Cart", defaultContent: { content: cartFile } },
        { name: "wishlist", label: "Wishlist" },
      ],
    })
  );
});

afterAll(() => {
  nextpressRegistries.specialPages.unregisterAddon(CORE_KEY);
  nextpressRegistries.specialPages.unregisterAddon("plugin:shop");
  rmSync(dir, { recursive: true, force: true });
});

function addPage(id: number, fields: Partial<PageEntry> = {}) {
  store.pages.set(id, {
    id,
    slug: `page-${id}`,
    title: `Page ${id}`,
    status: "published",
    pageType: CORE_PAGE_TYPE,
    ...fields,
  });
}

const typeOf = (id: number) => store.pages.get(id)!.specialType;

beforeEach(() => {
  store.pages.clear();
  store.routes = [];
  store.takenSlugs.clear();
});

test("a set gives the type to the page", async () => {
  addPage(1);

  await setSpecialType(1, "cart", db);

  expect(typeOf(1)).toBe("cart");
});

test("a change from one type to another is allowed", async () => {
  addPage(1, { specialType: "cart" });

  await setSpecialType(1, "wishlist", db);

  expect(typeOf(1)).toBe("wishlist");
});

test("a clear of a type with a registered default removes the type", async () => {
  addPage(1, { specialType: "cart" });

  await clearSpecialType(1, db);

  expect(typeOf(1)).toBeUndefined();
});

test("a clear of a type with no registered default is refused", async () => {
  addPage(1, { specialType: "wishlist" });

  await expect(clearSpecialType(1, db)).rejects.toThrow(
    new SpecialPageRefusal("This page is the Wishlist page. Assign another page first.")
  );
  expect(typeOf(1)).toBe("wishlist");
});

test("a change away from a type with no registered default is refused", async () => {
  addPage(1, { specialType: "wishlist" });

  await expect(setSpecialType(1, "cart", db)).rejects.toThrow(
    "This page is the Wishlist page. Assign another page first."
  );
});

test("a theme default does not make a type clearable", async () => {
  const content = path.join(dir, "theme.json");
  writeFileSync(content, JSON.stringify([node("theme")]));
  nextpressRegistries.theme.register(
    testAddon("nine", { specialPageDefaults: [{ specialPage: "wishlist", content }] }, { type: "theme", dir })
  );
  addPage(1, { specialType: "wishlist" });

  await expect(clearSpecialType(1, db)).rejects.toThrow("Assign another page first.");
  nextpressRegistries.theme.unregisterAddon("theme:nine");
});

test("a type held by another page is refused with a pointer to Settings", async () => {
  addPage(1, { specialType: "cart" });
  addPage(2);

  await expect(setSpecialType(2, "cart", db)).rejects.toThrow(
    "Another page is the Cart page. Replace it from Settings → Special pages."
  );
});

test("a refused change keeps the old type", async () => {
  addPage(1, { specialType: "wishlist" });
  addPage(2, { specialType: "cart" });

  await expect(setSpecialType(2, "wishlist", db)).rejects.toThrow(SpecialPageRefusal);
  expect(typeOf(2)).toBe("cart");
});

test("an unregistered type is refused", async () => {
  addPage(1);

  await expect(setSpecialType(1, "ghost", db)).rejects.toThrow(`"ghost" is not a special page.`);
});

test("a page of another page type is refused", async () => {
  addPage(1, { pageType: "blog:post" });

  await expect(setSpecialType(1, "cart", db)).rejects.toThrow("Only a page can be the Cart page.");
});

test("a draft page is refused", async () => {
  addPage(1, { status: "draft" });

  await expect(setSpecialType(1, "cart", db)).rejects.toThrow("The Cart page must be published.");
});

test("a set to a static-route type moves the page to the fixed URL with a redirect", async () => {
  addPage(1);

  const moved = await setSpecialType(1, "login", db);

  expect(store.routes).toEqual([{ pageId: 1, slug: "login", redirect: true }]);
  expect(moved).toEqual({ menuNames: ["menu-login"], urls: ["login"] });
});

test("a taken fixed URL is refused", async () => {
  addPage(1);
  store.takenSlugs.add("login");

  await expect(setSpecialType(1, "login", db)).rejects.toThrow("Another page already uses /login.");
});

test("a clear of a static-route type moves the page back to its own slug, with no redirect", async () => {
  addPage(1, { specialType: "login" });

  await clearSpecialType(1, db);

  expect(store.routes).toEqual([{ pageId: 1, slug: "page-1", redirect: false }]);
});

test("a stored type that is not registered can be cleared", async () => {
  addPage(1, { specialType: "ghost" });

  await clearSpecialType(1, db);

  expect(typeOf(1)).toBeUndefined();
});

test("a move in Settings takes the type from its holder, also with no registered default", async () => {
  addPage(1, { specialType: "home" });
  addPage(2);

  await reassignSpecialPage("home", 2, db);

  expect(typeOf(1)).toBeUndefined();
  expect(typeOf(2)).toBe("home");
});
