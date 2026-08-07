import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, truncateAll } from "../client";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";

vi.mock("NextPress/media/storage", () => ({
  putObject: async () => {},
  deleteObject: async () => {},
}));
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const session = vi.hoisted(() => ({ role: "editor" }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: "author", userRole: session.role }),
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserCreatePageOfType: async () => ({ canPublish: true }),
  canCurrentUserEditPage: async () => ({ canPublish: true }),
}));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageTemplates: async () => true,
}));

const { savePage } = await import("NextPress/page-builder/actions");
const { saveLayout, savePageTemplate } = await import("NextPress/page-builder/templateActions");
const { findPageById } = await import("NextPress/db/queries/pages");

const SECURE = "gated:secure";
const FREE = "gated:free";
const BLOCKED = { ok: false, error: "You cannot add or change: Secure box" };

function node(key: string, elementId: string, patch: Partial<CanvasNode> = {}): CanvasNode {
  return { key, elementId, props: {}, settings: {}, children: [], ...patch };
}

const secure = (patch: Partial<CanvasNode> = {}) => node("secure-1", SECURE, patch);
const free = (key = "free-1") => node(key, FREE);
const region = (children: CanvasNode[]) =>
  node("main-key", REGION_ELEMENT_ID, { settings: { name: "main" }, children });

function padding(key: string, top: number): StyleMap {
  return { viewports: { desktop: { [key]: { padding: { value: { default: { top } } } } } } };
}

async function create(content: CanvasNode[], styleSettings?: StyleMap) {
  const result = await savePage({ content, styleSettings, title: "T", slug: "t", status: "draft" });
  if (!result.ok) throw new Error(result.error);
  return result.page.id;
}

// The admin stores `stored`; the editor then saves `content` over it.
async function edit(
  content: CanvasNode[],
  stored: CanvasNode[],
  styles: { stored?: StyleMap; submitted?: StyleMap } = {}
) {
  session.role = "admin";
  const id = await create(stored, styles.stored);
  session.role = "editor";
  return savePage({ id, content, styleSettings: styles.submitted, title: "T", slug: "t", status: "draft" });
}

async function registerPost() {
  nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");
  nextpressRegistries.pageTypes.register(
    testAddon("blog", { pageTypes: [{ name: "post", slug: "post", pageTemplate: {} }] })
  );
}

beforeEach(async () => {
  await truncateAll();
  await seedUser("author");
  session.role = "editor";
  nextpressRegistries.pageTypes.unregisterAddon("core");
  registerCorePageTypes();
  nextpressRegistries.elements.unregisterAddon("plugin:gated");
  nextpressRegistries.elements.register(
    testAddon("gated", {
      pageElements: [
        { name: "secure", label: "Secure box", requiredRoles: ["admin"] },
        { name: "free", label: "Free box" },
      ],
    })
  );
});

afterAll(closeTestDb);

test("an unchanged blocked node passes", async () => {
  expect((await edit([secure()], [secure()])).ok).toBe(true);
});

test("a changed setting fails and the error names the label", async () => {
  const result = await edit([secure({ settings: { text: "b" } })], [secure({ settings: { text: "a" } })]);
  expect(result).toEqual(BLOCKED);
});

test("a changed prop fails", async () => {
  expect((await edit([secure({ props: { a: 2 } })], [secure({ props: { a: 1 } })])).ok).toBe(false);
});

test("a changed style fails", async () => {
  const result = await edit([secure()], [secure()], {
    stored: padding("secure-1", 1),
    submitted: padding("secure-1", 2),
  });
  expect(result.ok).toBe(false);
});

test("an unchanged style passes", async () => {
  const styles = padding("secure-1", 1);
  expect((await edit([secure()], [secure()], { stored: styles, submitted: styles })).ok).toBe(true);
});

test("a new key fails, and a label is named once", async () => {
  const result = await edit([secure(), secure({ key: "secure-2" }), secure({ key: "secure-3" })], [secure()]);
  expect(result).toEqual(BLOCKED);
});

test("a move passes", async () => {
  const stored = [node("box", FREE, { children: [secure()] }), free("other")];
  const moved = [node("box", FREE), node("other", FREE, { children: [secure()] })];
  expect((await edit(moved, stored)).ok).toBe(true);
});

test("a removal passes", async () => {
  expect((await edit([free()], [secure(), free()])).ok).toBe(true);
});

test("an allowed child added in a blocked container passes", async () => {
  expect((await edit([secure({ children: [free("child")] })], [secure()])).ok).toBe(true);
});

test("the admin skips the check", async () => {
  session.role = "admin";
  const result = await savePage({ content: [secure({ settings: { x: 1 } })], title: "T", slug: "t", status: "draft" });
  expect(result.ok).toBe(true);
});

test("a failed save writes nothing", async () => {
  session.role = "admin";
  const id = await create([free()]);
  session.role = "editor";

  const result = await savePage({ id, content: [secure()], title: "Changed", slug: "t", status: "draft" });

  expect(result.ok).toBe(false);
  expect((await findPageById(id))?.title).toBe("T");
});

test("a new page from a page template with a blocked node passes", async () => {
  await registerPost();
  session.role = "admin";
  await savePageTemplate({ pageType: "post", content: [region([secure()])], styleSettings: {} });

  session.role = "editor";
  const result = await savePage({ content: { main: [secure()] }, title: "T", slug: "p", status: "draft", pageType: "post" });
  expect(result.ok).toBe(true);
});

test("a page template save fails for a new blocked node and passes for the stored one", async () => {
  await registerPost();

  expect(await savePageTemplate({ pageType: "post", content: [region([secure()])], styleSettings: {} })).toEqual(BLOCKED);

  session.role = "admin";
  await savePageTemplate({ pageType: "post", content: [region([secure()])], styleSettings: {} });
  session.role = "editor";
  const result = await savePageTemplate({ pageType: "post", content: [region([secure(), free()])], styleSettings: {} });
  expect(result.ok).toBe(true);
});

test("a layout save fails for a new blocked node and passes for the stored one", async () => {
  expect(await saveLayout({ pageType: "page", content: [secure()], styleSettings: {} })).toEqual(BLOCKED);

  session.role = "admin";
  await saveLayout({ pageType: "page", content: [secure()], styleSettings: {} });
  session.role = "editor";
  const result = await saveLayout({ pageType: "page", content: [secure(), free()], styleSettings: {} });
  expect(result.ok).toBe(true);
});
