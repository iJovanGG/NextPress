import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, truncateAll } from "../client";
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
  canCurrentUserEditPage: async (page: { slug: string }) => page.slug !== "locked" && { canPublish: true },
  canCurrentUserUseBuilder: async () => true,
}));

const AUTHOR = "author";

const { savePage } = await import("NextPress/page-builder/actions");
const { findPageRoute } = await import("NextPress/db/queries/routes");
const { listMenuItems, replaceMenu } = await import("NextPress/db/queries/menus");
const { findPageById, updatePageById } = await import("NextPress/db/queries/pages");
const { draftPages } = await import("../../app/cpanel/(panel)/pages/deleteActions");

function item(label: string, routeId: number) {
  return { label, routeId, functionName: null, customUrl: null, openInNewTab: false, children: [] };
}

async function publishedPage(slug: string) {
  const saved = await savePage({ content: [], title: slug, slug, status: "published" });
  if (!saved.ok) throw new Error(saved.error);
  const route = await findPageRoute("page", saved.page.id);
  if (!route) throw new Error("no route");
  return { page: saved.page, routeId: route.id };
}

beforeAll(() => {
  nextpressRegistries.pageTypes.register(
    testAddon("core", { pageTypes: [{ name: "page" }], pageOptionGroups: [], pageOptions: [] })
  );
});

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(async () => {
  nextpressRegistries.pageTypes.unregisterAddon("plugin:core");
  await closeTestDb();
});

test("a page saved as a draft drops out of every menu", async () => {
  const about = await publishedPage("about");
  const contact = await publishedPage("contact");
  await replaceMenu("primary", [item("About", about.routeId), item("Contact", contact.routeId)]);
  await replaceMenu("footer", [item("About", about.routeId)]);

  const saved = await savePage({ id: about.page.id, content: [], title: "about", slug: "about", status: "draft" });

  expect(saved.ok).toBe(true);
  expect((await listMenuItems("primary")).map((menuItem) => menuItem.label)).toEqual(["Contact"]);
  expect(await listMenuItems("footer")).toEqual([]);
});

test("a trashed page refuses a save", async () => {
  const about = await publishedPage("about");
  await updatePageById(about.page.id, { status: "trash", deletedAt: new Date() });

  const saved = await savePage({ id: about.page.id, content: [], title: "about", slug: "about", status: "draft" });

  expect(saved).toEqual({ ok: false, error: "The page is in the trash. Restore it first." });
});

test("a published save keeps the menu items", async () => {
  const about = await publishedPage("about");
  await replaceMenu("primary", [item("About", about.routeId)]);

  await savePage({ id: about.page.id, content: [], title: "About us", slug: "about", status: "published" });

  expect(await listMenuItems("primary")).toHaveLength(1);
});

test("draftPages turns the pages into drafts and drops them out of every menu", async () => {
  const about = await publishedPage("about");
  const team = await publishedPage("team");
  const contact = await publishedPage("contact");
  await replaceMenu("primary", [item("About", about.routeId), item("Team", team.routeId), item("Contact", contact.routeId)]);

  expect(await draftPages([about.page.id, team.page.id])).toEqual({ ok: true });

  expect((await findPageById(about.page.id))?.status).toBe("draft");
  expect((await findPageById(team.page.id))?.status).toBe("draft");
  expect((await listMenuItems("primary")).map((menuItem) => menuItem.label)).toEqual(["Contact"]);
});

test("draftPages skips a page that is already a draft", async () => {
  const about = await publishedPage("about");
  const saved = await savePage({ content: [], title: "notes", slug: "notes", status: "draft" });
  if (!saved.ok) throw new Error(saved.error);

  expect(await draftPages([about.page.id, saved.page.id])).toEqual({ ok: true });
  expect((await findPageById(about.page.id))?.status).toBe("draft");
});

test("draftPages changes no page and keeps the menus when one page fails its guard", async () => {
  const about = await publishedPage("about");
  const locked = await publishedPage("locked");
  await replaceMenu("primary", [item("About", about.routeId)]);

  expect(await draftPages([about.page.id, locked.page.id])).toEqual({
    ok: false,
    error: '"locked": You cannot edit that page. No page was changed.',
  });
  expect((await findPageById(about.page.id))?.status).toBe("published");
  expect(await listMenuItems("primary")).toHaveLength(1);
});
