import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { getTerm } = await import("NextPress/db/queries/termLookup");
const { addRoute } = await import("NextPress/db/queries/routes");
const { terms } = await import("NextPress/db/schema/terms");
const { eq } = await import("drizzle-orm");

const capabilities = { manage: "m", edit: "m", delete: "m", assign: "m" };

nextpressRegistries.taxonomies.register(
  testAddon("tax", {
    taxonomies: [{ name: "category", slug: "category", pageTypes: ["page"], capabilities }],
  })
);

async function newTerm(taxonomy: string, slug: string, parentId?: number) {
  const [term] = await testDb
    .insert(terms)
    .values({ taxonomy, slug, title: `Title ${slug}`, parentId: parentId ?? null, termOptions: { color: "red" } })
    .returning();
  return term.id;
}

beforeEach(truncateAll);
afterAll(closeTestDb);

test("a term returns its seven fields and no others", async () => {
  const parent = await newTerm("category", "news");
  const child = await newTerm("category", "sport", parent);

  expect(await getTerm(child)).toEqual({
    id: child,
    taxonomy: "category",
    parentId: parent,
    title: "Title sport",
    slug: "sport",
    termOptions: { color: "red" },
    urlPath: null,
  });
});

test("a root term has a null parentId", async () => {
  const root = await newTerm("category", "news");

  expect((await getTerm(root))?.parentId).toBeNull();
});

test("urlPath is the route path when the term has a route", async () => {
  const id = await newTerm("category", "news");
  const routeId = await addRoute(null, "news", "term:category", id);
  await testDb.update(terms).set({ routeId }).where(eq(terms.id, id));

  expect((await getTerm(id))?.urlPath).toBe("news");
});

test("a missing id gives null", async () => {
  expect(await getTerm(9999)).toBeNull();
});

test("a term of an unregistered taxonomy gives null", async () => {
  const ghost = await newTerm("ghost", "ghost");

  expect(await getTerm(ghost)).toBeNull();
});
