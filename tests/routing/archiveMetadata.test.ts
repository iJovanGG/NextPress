import { afterEach, expect, test, vi } from "vitest";
import type { ArchiveTarget } from "NextPress/routing/resolveRoute";
import type { RegisteredTaxonomy } from "NextPress/registries/types/taxonomies";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_TERM_OPTIONS } from "NextPress/taxonomies/coreTermOptions";
import { CORE_TAXONOMY_OPTIONS } from "NextPress/taxonomies/coreTaxonomyOptions";
import { testAddon } from "../helpers/testAddon";

vi.mock("NextPress/head/siteSettings", () => ({
  getSiteSettings: async () => ({ siteName: "Acme", slogan: "", description: "", locale: "en-US", twitterHandle: "" }),
}));

const stored = new Map<string, unknown>();

vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  getSiteOption: async (key: string, fallback: unknown) => stored.get(key) ?? fallback,
}));

const { archiveMetadata } = await import("NextPress/routing/archiveMetadata");

const taxonomy = {
  name: "cat",
  slug: "category",
  label: "Category",
  pluralLabel: "Categories",
  pageTypes: [],
  routable: true,
  owner: "plugin:a",
  capabilities: { manage: "m", edit: "m", delete: "m", assign: "m" },
} as RegisteredTaxonomy;

function termArchive(options: Record<string, unknown>): ArchiveTarget {
  const term = { id: 1, taxonomy: "cat", title: "News", slug: "news", options };
  return { taxonomy, term, parents: [] } as unknown as ArchiveTarget;
}

afterEach(() => {
  stored.clear();
  nextpressRegistries.taxonomies.unregisterAddon("plugin:a");
});

function registerTaxonomy() {
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [{ name: "cat", slug: "category", pageTypes: [], routable: true, capabilities: taxonomy.capabilities }],
      termOptions: CORE_TERM_OPTIONS,
      taxonomyOptions: CORE_TAXONOMY_OPTIONS,
    })
  );
}

test("a term archive head carries the term's SEO values", async () => {
  registerTaxonomy();
  const metadata = await archiveMetadata(
    termArchive({
      "core:metaDescription": "All the news.",
      "core:noIndex": true,
      "core:ogTitle": "News on Facebook",
    }),
    "/category/news"
  );

  expect(metadata.description).toBe("All the news.");
  expect(metadata.robots).toEqual({ index: false });
  expect(metadata.openGraph?.title).toBe("News on Facebook");
  expect(metadata.title).toBe("News | Acme");
});

test("a term archive with no SEO values keeps the term title and no description", async () => {
  registerTaxonomy();
  const metadata = await archiveMetadata(termArchive({}), "/category/news");

  expect(metadata.title).toBe("News | Acme");
  expect(metadata.description).toBeUndefined();
  expect(metadata.robots).toBeUndefined();
});

test("the root archive with no settings keeps the plural label", async () => {
  registerTaxonomy();
  const metadata = await archiveMetadata({ taxonomy, parents: [] }, "/category");

  expect(metadata.title).toBe("Categories | Acme");
  expect(metadata.description).toBeUndefined();
});

test("the root title setting replaces the label in the title and keeps the site name", async () => {
  registerTaxonomy();
  stored.set("taxonomySettings:cat", { "core:archiveTitle": "All our posts" });
  const metadata = await archiveMetadata({ taxonomy, parents: [] }, "/category");

  expect(metadata.title).toBe("All our posts | Acme");
});

test("the root share card titles stay the plural label", async () => {
  registerTaxonomy();
  stored.set("taxonomySettings:cat", { "core:archiveTitle": "All our posts" });
  const metadata = await archiveMetadata({ taxonomy, parents: [] }, "/category");

  expect(metadata.openGraph?.title).toBe("Categories");
  expect(metadata.twitter?.title).toBe("Categories");
});

test("the root archive head carries the root SEO values", async () => {
  registerTaxonomy();
  stored.set("taxonomySettings:cat", {
    "core:metaDescription": "Every category.",
    "core:noFollow": true,
    "core:ogTitle": "Categories on Facebook",
  });
  const metadata = await archiveMetadata({ taxonomy, parents: [] }, "/category");

  expect(metadata.description).toBe("Every category.");
  expect(metadata.robots).toEqual({ follow: false });
  expect(metadata.openGraph?.title).toBe("Categories on Facebook");
});

test("a term with no description takes the root's descriptions", async () => {
  registerTaxonomy();
  stored.set("taxonomySettings:cat", {
    "core:metaDescription": "Root text.",
    "core:ogDescription": "Root Facebook text.",
    "core:twitterDescription": "Root Twitter text.",
  });
  const metadata = await archiveMetadata(termArchive({}), "/category/news");

  expect(metadata.description).toBe("Root text.");
  expect(metadata.openGraph?.description).toBe("Root Facebook text.");
  expect(metadata.twitter?.description).toBe("Root Twitter text.");
});

test("a term's own description beats the root's, and an empty one does not", async () => {
  registerTaxonomy();
  stored.set("taxonomySettings:cat", { "core:metaDescription": "Root text." });

  const own = await archiveMetadata(termArchive({ "core:metaDescription": "News text." }), "/category/news");
  const empty = await archiveMetadata(termArchive({ "core:metaDescription": "" }), "/category/news");

  expect(own.description).toBe("News text.");
  expect(empty.description).toBe("Root text.");
});

test("a term does not take the root's title, robots flags or share titles", async () => {
  registerTaxonomy();
  stored.set("taxonomySettings:cat", {
    "core:archiveTitle": "All our posts",
    "core:noIndex": true,
    "core:noFollow": true,
    "core:ogTitle": "Root on Facebook",
    "core:twitterTitle": "Root on Twitter",
  });
  const metadata = await archiveMetadata(termArchive({}), "/category/news");

  expect(metadata.title).toBe("News | Acme");
  expect(metadata.robots).toBeUndefined();
  expect(metadata.openGraph?.title).toBe("News");
  expect(metadata.twitter?.title).toBe("News");
});
