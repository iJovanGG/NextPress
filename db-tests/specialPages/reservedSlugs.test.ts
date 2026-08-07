import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { registerCorePageTypes } from "../../tests/helpers/testAddon";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";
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
const RESERVED = { ok: false, error: "That URL is reserved." };

const { savePage } = await import("NextPress/page-builder/actions");
const { uniqueSlug } = await import("NextPress/db/queries/pages");
const { setSpecialType, SpecialPageRefusal } = await import(
  "NextPress/special-pages/assignSpecialPage"
);
const { pages } = await import("NextPress/db/schema/pages");
const { savePageRoute } = await import("NextPress/db/queries/routes");
const { eq } = await import("drizzle-orm");

const coreAddon = {
  key: CORE_KEY,
  name: CORE_KEY,
  type: "core" as const,
  dir: process.cwd(),
  manifest: { name: CORE_KEY, specialPages: CORE_SPECIAL_PAGES },
};

async function page(title: string, slug: string) {
  const saved = await savePage({ content: [], title, slug, status: "published" });
  if (!saved.ok) throw new Error(saved.error);
  return saved.page;
}

// Old data: a page that took the slug before the URL was forbidden. Written past
// savePage, which refuses the slug now.
async function pageSavedBeforeReserving(title: string, slug: string) {
  const saved = await page(title, `${slug}-old`);
  await testDb.update(pages).set({ slug }).where(eq(pages.id, saved.id));
  await savePageRoute("page", saved.id, slug, title, { parentId: null, targetType: "pageType:page" }, null, false);
  return { ...saved, slug };
}

beforeAll(() => {
  registerCorePageTypes();
  nextpressRegistries.specialPages.register(coreAddon);
});

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(async () => {
  nextpressRegistries.specialPages.unregisterAddon(CORE_KEY);
  await closeTestDb();
});

test("a slug made from the title skips a reserved URL", async () => {
  expect(await uniqueSlug("login", "page")).toBe("login-2");
  expect(await uniqueSlug("about", "page")).toBe("about");
});

test.each(["reset-password", "not-found", "forbidden", "unauthorized"])("the fixed URL %s is reserved", async (slug) => {
  expect(await uniqueSlug(slug, "page")).toBe(`${slug}-2`);
});

test("an addon page type may use a slug that is reserved at the root", async () => {
  expect(await uniqueSlug("login", "post")).toBe("login");
});

test("a page titled Login gets login-2 when its slug is left blank", async () => {
  const saved = await savePage({ content: [], title: "Login", slug: "", status: "published" });

  expect(saved).toMatchObject({ ok: true, page: { slug: "login-2" } });
});

test("a typed slug that is reserved is refused, on create and on update", async () => {
  const about = await page("About", "about");

  const created = await savePage({ content: [], title: "Sign in", slug: "login", status: "published" });
  const renamed = await savePage({ id: about.id, content: [], title: "About", slug: "login", status: "published" });

  expect(created).toEqual(RESERVED);
  expect(renamed).toEqual(RESERVED);
});

test("a save that keeps the reserved slug of an old page is not refused", async () => {
  const old = await pageSavedBeforeReserving("Old", "login");

  const saved = await savePage({ id: old.id, content: [], title: "Older", slug: "login", status: "published" });

  expect(saved).toMatchObject({ ok: true });
});

test("the page that holds the type keeps its own slug", async () => {
  const signIn = await page("Sign in", "signin");
  await setSpecialType(signIn.id, "login", testDb);

  const saved = await savePage({ id: signIn.id, content: [], title: "Sign in", slug: "signin", status: "published" });

  expect(saved).toMatchObject({ ok: true });
  const [stored] = await testDb.select({ slug: pages.slug }).from(pages).where(eq(pages.id, signIn.id));
  expect(stored.slug).toBe("signin");
});

test("assigning login is refused when another page already uses /login", async () => {
  await pageSavedBeforeReserving("Old", "login");
  const signIn = await page("Sign in", "signin");

  const assigned = setSpecialType(signIn.id, "login", testDb);

  await expect(assigned).rejects.toThrow(SpecialPageRefusal);
  await expect(assigned).rejects.toThrow("Another page already uses /login.");
});
