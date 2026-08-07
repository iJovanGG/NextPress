import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import path from "node:path";
import { eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The assignment rules run against a real Postgres, since the unique index and
// the transaction are part of them. The guard and revalidation stand in for a
// request this test does not have.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

let allowed = true;
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageOptions: async () => allowed,
}));

const AUTHOR = "author";
const LOGIN_DEFAULT = "nextpress/special-pages/defaults/login.json";

const { createPage, findPageById } = await import("NextPress/db/queries/pages");
const { pages } = await import("NextPress/db/schema/pages");
const { setSpecialType, reassignSpecialPage } = await import("NextPress/special-pages/assignSpecialPage");
const { saveSpecialPages } = await import("../../app/cpanel/(panel)/options/special-pages/actions");
const { loadSpecialPageChoices, searchSpecialPageChoices } = await import(
  "../../app/cpanel/(panel)/options/special-pages/actions"
);

async function page(
  title: string,
  input: { pageType?: string; status?: "draft" | "published"; slug?: string } = {}
) {
  return createPage({
    slug: input.slug ?? title.toLowerCase(),
    title,
    content: [],
    authorId: AUTHOR,
    pageType: input.pageType ?? "page",
    status: input.status ?? "published",
  });
}

async function typeOf(id: number) {
  return (await findPageById(id))?.specialType;
}

function form(values: Record<string, number | string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, String(value));
  return data;
}

beforeAll(() => {
  nextpressRegistries.specialPages.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: process.cwd(),
    manifest: { name: CORE_KEY, specialPages: CORE_SPECIAL_PAGES },
  });
  nextpressRegistries.specialPages.register(
    testAddon("shop", {
      specialPages: [
        { name: "cart", label: "Cart" },
        { name: "wishlist", label: "Wishlist", defaultContent: { content: path.resolve(LOGIN_DEFAULT) } },
      ],
    })
  );
});

beforeEach(async () => {
  allowed = true;
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(async () => {
  nextpressRegistries.specialPages.unregisterAddon(CORE_KEY);
  nextpressRegistries.specialPages.unregisterAddon("plugin:shop");
  await closeTestDb();
});

test("assign gives the type to a page, and only that entry carries it", async () => {
  const about = await page("About");
  const contact = await page("Contact");

  await setSpecialType(about.id, "home", testDb);

  expect((await findPageById(about.id))?.specialType).toBe("home");
  const normal = await findPageById(contact.id);
  expect(normal).toBeDefined();
  expect("specialType" in normal!).toBe(false);
});

test("reassign moves the type to a different page, and the old page loses it", async () => {
  const about = await page("About");
  const contact = await page("Contact");
  await setSpecialType(about.id, "home", testDb);

  await reassignSpecialPage("home", contact.id, testDb);

  expect(await typeOf(contact.id)).toBe("home");
  expect("specialType" in (await findPageById(about.id))!).toBe(false);
});

test("assign and reassign refuse an unregistered name", async () => {
  const about = await page("About");

  await expect(setSpecialType(about.id, "nope", testDb)).rejects.toThrow('"nope" is not a special page');
  await expect(reassignSpecialPage("nope", about.id, testDb)).rejects.toThrow('No page holds "nope"');
});

test("assign and reassign refuse a page that is not a core page", async () => {
  const holder = await page("About");
  await setSpecialType(holder.id, "home", testDb);
  const post = await page("Post", { pageType: "blogPost" });

  await expect(setSpecialType(post.id, "cart", testDb)).rejects.toThrow("Only a page");
  await expect(reassignSpecialPage("home", post.id, testDb)).rejects.toThrow("Only a page");
  expect(await typeOf(holder.id)).toBe("home");
});

test("assign and reassign refuse a page that is not published", async () => {
  const holder = await page("About");
  await setSpecialType(holder.id, "home", testDb);
  const draft = await page("Draft", { status: "draft" });

  await expect(setSpecialType(draft.id, "cart", testDb)).rejects.toThrow("published");
  await expect(reassignSpecialPage("home", draft.id, testDb)).rejects.toThrow("published");
  expect(await typeOf(holder.id)).toBe("home");
});

test("assign and reassign refuse to take a page off a type with no registered default", async () => {
  const holder = await page("About");
  const login = await page("Login");
  await setSpecialType(holder.id, "home", testDb);
  await setSpecialType(login.id, "login", testDb);

  await expect(setSpecialType(login.id, "cart", testDb)).rejects.toThrow("This page is the Login page.");
  await expect(reassignSpecialPage("home", login.id, testDb)).rejects.toThrow("This page is the Login page.");
  expect(await typeOf(holder.id)).toBe("home");
  expect(await typeOf(login.id)).toBe("login");
});

test("assign refuses a held type, and reassign refuses an empty type or the holder", async () => {
  const about = await page("About");
  const contact = await page("Contact");

  await expect(reassignSpecialPage("home", about.id, testDb)).rejects.toThrow("No page");
  await setSpecialType(about.id, "home", testDb);

  await expect(setSpecialType(contact.id, "home", testDb)).rejects.toThrow("Another page is the Home page.");
  await expect(reassignSpecialPage("home", about.id, testDb)).rejects.toThrow("already");
});

test("the database refuses two pages with one type", async () => {
  const about = await page("About");
  const contact = await page("Contact");
  await testDb.update(pages).set({ specialType: "home" }).where(eq(pages.id, about.id));

  await expect(
    testDb.update(pages).set({ specialType: "home" }).where(eq(pages.id, contact.id))
  ).rejects.toThrow();
});

test("the load action lists published core pages without another type, plus the holder", async () => {
  const about = await page("About");
  const contact = await page("Contact");
  const login = await page("Login");
  await page("Draft", { status: "draft" });
  await page("Post", { pageType: "blogPost" });
  await setSpecialType(about.id, "home", testDb);
  await setSpecialType(login.id, "login", testDb);

  const { options } = await loadSpecialPageChoices("home", 1);

  expect(options).toEqual([
    { value: String(about.id), label: "About" },
    { value: String(contact.id), label: "Contact" },
  ]);
});

test("the load action keeps a holder that is no longer published", async () => {
  const about = await page("About");
  await setSpecialType(about.id, "home", testDb);
  await testDb.update(pages).set({ status: "draft" }).where(eq(pages.id, about.id));

  const { options } = await loadSpecialPageChoices("home", 1);

  expect(options.map((option) => option.value)).toEqual([String(about.id)]);
});

test("an option is labelled with the slug when the title is empty", async () => {
  const untitled = await page("", { slug: "untitled" });

  const { options } = await loadSpecialPageChoices("home", 1);

  expect(options).toEqual([{ value: String(untitled.id), label: "untitled" }]);
});

test("the search action matches the title or the slug, without regard to case", async () => {
  const about = await page("About us");
  const contact = await page("Reach out", { slug: "contact-page" });
  await page("Shop");

  expect((await searchSpecialPageChoices("home", "ABOUT", 1)).options.map((o) => o.value)).toEqual([
    String(about.id),
  ]);
  expect((await searchSpecialPageChoices("home", "contact", 1)).options.map((o) => o.value)).toEqual([
    String(contact.id),
  ]);
});

test("the search treats % and _ as plain characters", async () => {
  await page("Shop");

  expect((await searchSpecialPageChoices("home", "%", 1)).options).toEqual([]);
  expect((await searchSpecialPageChoices("home", "_", 1)).options).toEqual([]);
});

test("the actions return 15 options a page and say whether more follow", async () => {
  for (let index = 10; index < 26; index++) await page(`Page ${index}`);

  const first = await loadSpecialPageChoices("home", 1);
  const second = await loadSpecialPageChoices("home", 2);
  const searched = await searchSpecialPageChoices("home", "page", 2);

  expect(first.options).toHaveLength(15);
  expect(first.hasMore).toBe(true);
  expect(second.options.map((option) => option.label)).toEqual(["Page 25"]);
  expect(second.hasMore).toBe(false);
  expect(searched.options.map((option) => option.label)).toEqual(["Page 25"]);
});

test("the actions return an empty page for an unknown type or a bad page number", async () => {
  await page("About");
  const empty = { options: [], hasMore: false };

  expect(await loadSpecialPageChoices("nope", 1)).toEqual(empty);
  expect(await loadSpecialPageChoices("home", 0)).toEqual(empty);
  expect(await searchSpecialPageChoices("home", "About", 1.5)).toEqual(empty);
});

test("the actions are refused without the capability", async () => {
  allowed = false;

  await expect(loadSpecialPageChoices("home", 1)).rejects.toThrow();
  await expect(searchSpecialPageChoices("home", "a", 1)).rejects.toThrow();
});

test("save applies an assignment and a move together", async () => {
  const about = await page("About");
  const contact = await page("Contact");
  const shop = await page("Shop");
  await setSpecialType(about.id, "home", testDb);

  const result = await saveSpecialPages({}, form({ home: contact.id, login: shop.id }));

  expect(result).toEqual({ message: "Saved." });
  expect(await typeOf(contact.id)).toBe("home");
  expect(await typeOf(shop.id)).toBe("login");
  expect("specialType" in (await findPageById(about.id))!).toBe(false);
});

test("save applies no change when one is refused", async () => {
  const about = await page("About");
  const contact = await page("Contact");
  const draft = await page("Draft", { status: "draft" });
  await setSpecialType(about.id, "home", testDb);

  const result = await saveSpecialPages({}, form({ home: contact.id, login: draft.id }));

  expect(result.error).toContain("published");
  expect(await typeOf(about.id)).toBe("home");
  expect(await typeOf(contact.id)).toBeUndefined();
  expect(await typeOf(draft.id)).toBeUndefined();
});

test("save changes nothing for No page on a type that no page holds", async () => {
  const result = await saveSpecialPages({}, form({ home: "", login: "" }));

  expect(result).toEqual({ message: "Saved." });
});

test("save clears a type with a registered default for No page", async () => {
  const about = await page("About");
  await setSpecialType(about.id, "wishlist", testDb);

  const result = await saveSpecialPages({}, form({ wishlist: "" }));

  expect(result).toEqual({ message: "Saved." });
  expect(await typeOf(about.id)).toBeUndefined();
});

test("save refuses No page for a type with no registered default", async () => {
  const about = await page("About");
  await setSpecialType(about.id, "home", testDb);

  const result = await saveSpecialPages({}, form({ home: "" }));

  expect(result).toEqual({ error: "This page is the Home page. Assign another page first." });
  expect(await typeOf(about.id)).toBe("home");
});

test("the load action offers No page first only for a type with a registered default", async () => {
  const about = await page("About");

  expect((await loadSpecialPageChoices("wishlist", 1)).options).toEqual([
    { value: "", label: "No page" },
    { value: String(about.id), label: "About" },
  ]);
  expect((await loadSpecialPageChoices("home", 1)).options).toEqual([{ value: String(about.id), label: "About" }]);
  expect((await searchSpecialPageChoices("wishlist", "About", 1)).options).toEqual([
    { value: String(about.id), label: "About" },
  ]);
});

test("save changes nothing for a posted value that is not a page id", async () => {
  const about = await page("About");
  await setSpecialType(about.id, "home", testDb);

  const result = await saveSpecialPages({}, form({ home: "x", login: "1.5" }));

  expect(result).toEqual({ message: "Saved." });
  expect(await typeOf(about.id)).toBe("home");
});

test("save is refused without the capability", async () => {
  const about = await page("About");
  allowed = false;

  const result = await saveSpecialPages({}, form({ home: about.id }));

  expect(result).toEqual({ error: "Not allowed." });
  expect(await typeOf(about.id)).toBeUndefined();
});
