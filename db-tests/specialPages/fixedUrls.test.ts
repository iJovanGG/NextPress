import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { CORE_DIR, registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`permanent:${url}`);
  },
}));
let managesOptions = true;
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageOptions: async () => managesOptions,
}));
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
// A special page with a fixed URL and no registered default.
const REFUSAL = {
  ok: false,
  error: "This page is the Landing page. Assign another page first.",
};

async function withLandingType(run: () => Promise<void>): Promise<void> {
  nextpressRegistries.specialPages.register(
    testAddon("shop", { specialPages: [{ name: "landing", label: "Landing", staticRoute: "/landing" }] })
  );
  try {
    await run();
  } finally {
    nextpressRegistries.specialPages.unregisterAddon("plugin:shop");
  }
}

const { savePage, loadPage, loadPageDefaults } = await import("NextPress/page-builder/actions");
const { setSpecialType, reassignSpecialPage } = await import(
  "NextPress/special-pages/assignSpecialPage"
);
const { resolveRoute } = await import("NextPress/routing/resolveRoute");
const { trashPages } = await import("../../app/cpanel/(panel)/pages/deleteActions");
const { addPageTypeRoute, findPageRoute, savePageRoute } = await import("NextPress/db/queries/routes");
const { pages } = await import("NextPress/db/schema/pages");
const { listMenuItems, replaceMenu } = await import("NextPress/db/queries/menus");
const { buildMenuTree } = await import("NextPress/menus/buildMenuTree");
const { routes } = await import("NextPress/db/schema/routes");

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

async function resolved(path: string): Promise<string> {
  try {
    const found = await resolveRoute(path.split("/"));
    return found?.kind === "page" ? `page:${found.page.id}` : "404";
  } catch (error) {
    return (error as Error).message;
  }
}

function registerCoreSpecialPages() {
  nextpressRegistries.specialPages.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, specialPages: CORE_SPECIAL_PAGES },
  });
}

beforeAll(() => {
  registerCorePageTypes();
  registerCoreSpecialPages();
});

beforeEach(async () => {
  managesOptions = true;
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(async () => {
  nextpressRegistries.specialPages.unregisterAddon(CORE_KEY);
  await closeTestDb();
});

test("assigning home moves the route to the empty root slug and leaves a redirect at the old URL", async () => {
  const about = await page("About", "about");

  await setSpecialType(about.id, "home", testDb);

  expect(await findPageRoute("page", about.id)).toMatchObject({ urlPath: "", slug: "", refId: null });
  expect(await resolved("about")).toBe("permanent:/");
});

test("assigning login moves the route to /login, which resolves to the page", async () => {
  const contact = await page("Contact", "contact");

  await setSpecialType(contact.id, "login", testDb);

  expect(await resolved("contact")).toBe("permanent:/login");
  expect(await resolved("login")).toBe(`page:${contact.id}`);
});

test("assigning reset-password moves the route to /reset-password, which resolves to the page", async () => {
  const contact = await page("Contact", "contact");

  await setSpecialType(contact.id, "reset-password", testDb);

  expect(await resolved("contact")).toBe("permanent:/reset-password");
  expect(await resolved("reset-password")).toBe(`page:${contact.id}`);
});

test("a save of a page with a fixed URL keeps its route", async () => {
  const about = await page("About", "about");
  await setSpecialType(about.id, "home", testDb);

  const saved = await savePage({ id: about.id, content: [], title: "About us", slug: "", status: "published" });

  expect(saved).toMatchObject({ ok: true });
  expect(await findPageRoute("page", about.id)).toMatchObject({ urlPath: "" });
});

test("a save that changes the slug of a page with a fixed URL is refused", async () => {
  await withLandingType(async () => {
    const about = await page("About", "about");
    await setSpecialType(about.id, "landing", testDb);

    const renamed = await savePage({ id: about.id, content: [], title: "About", slug: "other", status: "published" });
    const same = await savePage({ id: about.id, content: [], title: "About", slug: "about", status: "published" });

    expect(renamed).toEqual(REFUSAL);
    expect(same).toMatchObject({ ok: true });
    expect(await resolved("other")).toBe("404");
  });
});

test("a slug change of a page whose type has a registered default says to clear the type", async () => {
  const signIn = await page("Sign in", "signin");
  await setSpecialType(signIn.id, "login", testDb);

  const renamed = await savePage({ id: signIn.id, content: [], title: "Sign in", slug: "other", status: "published" });

  expect(renamed).toEqual({ ok: false, error: "This page is the Login page. Clear its special type first." });
});

test("an unpublish clears a static-route type and moves the page back to its own slug", async () => {
  const signIn = await page("Sign in", "signin");
  await setSpecialType(signIn.id, "login", testDb);

  const saved = await savePage({ id: signIn.id, content: [], title: "Sign in", slug: "", status: "draft" });

  expect(saved).toMatchObject({ ok: true });
  expect((await loadPage(signIn.id))?.specialType).toBeUndefined();
  expect(await findPageRoute("page", signIn.id)).toMatchObject({ urlPath: "signin" });
});

test("a trash clears a static-route type and frees the fixed URL", async () => {
  const signIn = await page("Sign in", "signin");
  await setSpecialType(signIn.id, "login", testDb);

  expect(await trashPages([signIn.id])).toEqual({ ok: true });

  expect(await resolved("login")).toBe("404");
  expect(await resolved("signin")).toBe("404");
});

test("a save that changes the parent route of a page with a fixed URL is refused", async () => {
  await withLandingType(async () => {
    const about = await page("About", "about");
    await setSpecialType(about.id, "landing", testDb);

    const moved = await savePage({
      id: about.id,
      content: [],
      title: "About",
      slug: "about",
      status: "published",
      urlParentId: 1,
    });

    expect(moved).toEqual(REFUSAL);
  });
});

test("a save may rename a page whose special type has no fixed URL", async () => {
  nextpressRegistries.specialPages.register(
    testAddon("shop", { specialPages: [{ name: "cart", label: "Cart" }] })
  );
  try {
    const basket = await page("Basket", "basket");
    await setSpecialType(basket.id, "cart", testDb);

    const renamed = await savePage({ id: basket.id, content: [], title: "Basket", slug: "cart", status: "published" });

    expect(renamed.ok).toBe(true);
    expect(await resolved("cart")).toBe(`page:${basket.id}`);
  } finally {
    nextpressRegistries.specialPages.unregisterAddon("plugin:shop");
  }
});

test("a page whose special type is no longer registered changes its slug and parent without a redirect", async () => {
  const about = await page("About", "about");
  await setSpecialType(about.id, "home", testDb);
  nextpressRegistries.specialPages.unregisterAddon(CORE_KEY);
  try {
    const renamed = await savePage({ id: about.id, content: [], title: "About", slug: "about-us", status: "published" });
    // Core pages take no url parent, so the page's own rule answers here, not the Home refusal.
    const moved = await savePage({
      id: about.id,
      content: [],
      title: "About",
      slug: "about-us",
      status: "published",
      urlParentId: 999,
    });

    expect(renamed.ok).toBe(true);
    expect(moved).toEqual({ ok: false, error: "Pages cannot have a url parent." });
    expect(await resolved("about-us")).toBe(`page:${about.id}`);
  } finally {
    registerCoreSpecialPages();
  }
});

test("reassign moves the old page's route to the root with no redirect, and the new page's route to the fixed URL", async () => {
  const about = await page("About", "about");
  const contact = await page("Contact", "contact");
  await setSpecialType(about.id, "home", testDb);
  await reassignSpecialPage("home", contact.id, testDb);

  expect(await findPageRoute("page", about.id)).toMatchObject({ urlPath: "about", refId: null });
  expect((await loadPage(about.id))?.slug).toBe("about");
  expect(await resolved("about")).toBe(`page:${about.id}`);
  expect(await resolved("contact")).toBe("permanent:/");
  expect(await findPageRoute("page", contact.id)).toMatchObject({ urlPath: "" });
  const oldRedirects = await testDb.select().from(routes).where(and(eq(routes.routeType, "redirect"), eq(routes.urlPath, "")));
  expect(oldRedirects).toEqual([]);
});

test("a page that loses the type with no route gets a root route with its own slug", async () => {
  const about = await page("Company", "about-us");
  const contact = await page("Contact", "contact");
  await setSpecialType(about.id, "home", testDb);
  await testDb.delete(routes).where(and(eq(routes.targetId, about.id)));
  await reassignSpecialPage("home", contact.id, testDb);

  expect(await findPageRoute("page", about.id)).toMatchObject({
    urlPath: "about-us",
    refId: null,
    routeType: "canonical",
  });
  expect(await resolved("about-us")).toBe(`page:${about.id}`);
});

test("a menu item that links to the page's route follows the move", async () => {
  const about = await page("About", "about");
  const contact = await page("Contact", "contact");
  const route = await findPageRoute("page", about.id);
  await replaceMenu("primary", [
    { label: "About", routeId: route!.id, functionName: null, customUrl: null, openInNewTab: false, children: [] },
  ]);
  const link = async () => buildMenuTree(await listMenuItems("primary")).menuItems[0].link;
  expect(await link()).toBe("/about");

  await setSpecialType(about.id, "home", testDb);
  expect(await link()).toBe("/");

  await reassignSpecialPage("home", contact.id, testDb);
  expect(await link()).toBe("/about");
});

test("the canonical route of login wins over an old URL of another page after the role moves and returns", async () => {
  const old = await pageSavedBeforeReserving("Old", "login");
  await savePage({ id: old.id, content: [], title: "Old", slug: "signin", status: "published" });
  const first = await page("First", "first");
  const second = await page("Second", "second");

  await setSpecialType(first.id, "login", testDb);
  expect(await resolved("login")).toBe(`page:${first.id}`);

  await reassignSpecialPage("login", second.id, testDb);
  expect(await resolved("login")).toBe(`page:${second.id}`);

  await reassignSpecialPage("login", first.id, testDb);
  expect(await resolved("login")).toBe(`page:${first.id}`);
  expect(await resolved("first")).toBe("permanent:/login");
});

test("the builder carries the fixed URL of the page", async () => {
  const about = await page("About", "about");
  await setSpecialType(about.id, "home", testDb);

  expect((await loadPage(about.id))?.fixedUrl).toBe("/");
});

test("a builder save sets the type after the content and shows the fixed URL", async () => {
  const saved = await savePage({ content: [], title: "Sign in", slug: "signin", status: "published", specialType: "login" });

  expect(saved).toMatchObject({ ok: true, page: { specialType: "login", specialLabel: "Login", fixedUrl: "/login" } });
  expect(saved).not.toHaveProperty("specialTypeError");
  expect(await resolved("login")).toBe(`page:${saved.ok && saved.page.id}`);
});

test("a builder save clears the type for an empty value", async () => {
  const signIn = await page("Sign in", "signin");
  await setSpecialType(signIn.id, "login", testDb);

  const saved = await savePage({ id: signIn.id, content: [], title: "Sign in", slug: "", status: "published", specialType: "" });

  expect(saved).toMatchObject({ ok: true });
  expect((await loadPage(signIn.id))?.specialType).toBeUndefined();
});

test("a builder save ignores the type for a user without manage_options", async () => {
  managesOptions = false;

  const saved = await savePage({ content: [], title: "Sign in", slug: "signin", status: "published", specialType: "login" });

  expect(saved).toMatchObject({ ok: true });
  expect(saved.ok && saved.page.specialType).toBeUndefined();
});

test("a refused type keeps the saved content and returns the refusal with the page", async () => {
  const first = await page("Sign in", "signin");
  await setSpecialType(first.id, "login", testDb);
  const second = await page("Log in", "log-in");

  const saved = await savePage({ id: second.id, content: [], title: "Log in now", slug: "", status: "published", specialType: "login" });

  expect(saved).toMatchObject({
    ok: true,
    page: { id: second.id, title: "Log in now" },
    specialTypeError: "The content is saved. Another page is the Login page. Replace it from Settings → Special pages.",
  });
  expect((await loadPage(second.id))?.title).toBe("Log in now");
  expect((await loadPage(first.id))?.specialType).toBe("login");
});

test("a builder save ignores the type on a page type other than a core page", async () => {
  nextpressRegistries.pageTypes.register(testAddon("blog", { pageTypes: [{ name: "post", slug: "post" }] }));
  await addPageTypeRoute("post", "post", "Posts");
  try {
    const saved = await savePage({
      content: [],
      title: "Sign in",
      slug: "signin",
      status: "published",
      pageType: "post",
      specialType: "login",
    });

    expect(saved).toMatchObject({ ok: true });
    expect(saved.ok && saved.page.specialType).toBeUndefined();
  } finally {
    nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");
  }
});

test("the builder defaults give the default of a type, also when another page holds it", async () => {
  const signIn = await page("Sign in", "signin");
  await setSpecialType(signIn.id, "login", testDb);

  const defaults = await loadPageDefaults("page", "login");

  expect(defaults.pageStart).toBeDefined();
  expect(defaults.specialDefault?.content.length).toBeGreaterThan(0);
});

test("the builder defaults give only the page start for a type with no default or no type", async () => {
  await withLandingType(async () => {
    expect(await loadPageDefaults("page", "landing")).not.toHaveProperty("specialDefault");
  });
  expect(await loadPageDefaults("page")).not.toHaveProperty("specialDefault");
});

test("a draft save keeps the content and says that the page must be published for the type", async () => {
  const saved = await savePage({ content: [], title: "Sign in", slug: "signin", status: "draft", specialType: "login" });

  expect(saved).toMatchObject({
    ok: true,
    page: { title: "Sign in", status: "draft" },
    specialTypeError: "The content is saved, but the page must be published to become the Login page.",
  });
  expect(saved.ok && saved.page.specialType).toBeUndefined();
});
