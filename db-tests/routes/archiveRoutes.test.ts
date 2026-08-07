import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

const capabilities = {
  manage: "manage_terms",
  edit: "manage_terms",
  delete: "manage_terms",
  assign: "manage_terms",
};

const { addPageTypeRoute, addTaxonomyRoute } = await import("NextPress/db/queries/routes");
const { createTerm } = await import("NextPress/db/queries/terms");
const { resolveRoute } = await import("NextPress/routing/resolveRoute");

function ownedBy(name: string) {
  const owner = `plugin:${name}`;
  return {
    pageTypes: nextpressRegistries.pageTypes.ownedBy(owner).pageTypes.map((pageType) => pageType.name),
    taxonomies: nextpressRegistries.taxonomies.ownedBy(owner),
  };
}

function activateTaxonomies() {
  nextpressRegistries.taxonomies.register(
    testAddon("tax", {
      taxonomies: [
        { name: "category", pluralLabel: "Categories", routable: true, slug: "category", pageTypes: ["page"], capabilities },
        { name: "tag", slug: "tag", pageTypes: ["page"], capabilities },
      ],
    })
  );
  nextpressRegistries.targetTypes.sync(ownedBy("tax"));
}

function deactivateTaxonomies() {
  const affected = ownedBy("tax");
  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  nextpressRegistries.targetTypes.sync(affected);
}

beforeAll(() => {
  registerCorePageTypes();
  activateTaxonomies();
});

beforeEach(async () => {
  await truncateAll();
  await seedUser("author");
  await addTaxonomyRoute("category", "category", "Categories");
  await addTaxonomyRoute("tag", "tag", "Tags");
});

afterAll(async () => {
  deactivateTaxonomies();
  await closeTestDb();
});

async function term(title: string, parentId: number | null = null, name = "category"): Promise<number> {
  const result = await createTerm({ name }, { title, slug: "", parentId });
  if ("error" in result) throw new Error(result.error);
  return result.id;
}

async function archiveAt(url: string) {
  const route = await resolveRoute(url.split("/"));
  return route?.kind === "archive" ? route.archive : undefined;
}

test("the root url of a routable taxonomy resolves to a root archive", async () => {
  const archive = await archiveAt("category");

  expect(archive?.taxonomy.name).toBe("category");
  expect(archive?.term).toBeUndefined();
  expect(archive?.parents).toEqual([]);
});

test("a term url resolves to the term, and a top-level term has no parents", async () => {
  const news = await term("News");

  const archive = await archiveAt("category/news");

  expect(archive?.term).toMatchObject({ id: news, slug: "news", title: "News", taxonomy: "category" });
  expect(archive?.parents).toEqual([]);
});

test("a nested term lists its parents from the top of the tree to the direct parent", async () => {
  const world = await term("World");
  const europe = await term("Europe", world);
  await term("France", europe);

  const archive = await archiveAt("category/world/europe/france");

  expect(archive?.term?.slug).toBe("france");
  expect(archive?.parents).toEqual([
    { termId: world, termSlug: "world", termTitle: "World" },
    { termId: europe, termSlug: "europe", termTitle: "Europe" },
  ]);
});

test("the urls of a non-routable taxonomy resolve to nothing", async () => {
  await term("Red", null, "tag");

  expect(await resolveRoute(["tag"])).toBeUndefined();
  expect(await resolveRoute(["tag", "red"])).toBeUndefined();
});

test("the urls of an inactive taxonomy resolve to nothing", async () => {
  await term("News");
  deactivateTaxonomies();
  try {
    expect(await resolveRoute(["category"])).toBeUndefined();
    expect(await resolveRoute(["category", "news"])).toBeUndefined();
  } finally {
    activateTaxonomies();
  }
});

test("an unknown term url is not an archive", async () => {
  expect(await resolveRoute(["category", "missing"])).toBeUndefined();
});

test("a page type root still resolves to nothing", async () => {
  await addPageTypeRoute("page-root", "page", "Pages");

  expect(await resolveRoute(["page-root"])).toBeUndefined();
});
