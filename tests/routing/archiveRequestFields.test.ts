import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ArchiveTarget } from "NextPress/routing/resolveRoute";
import type { RegisteredTaxonomy } from "NextPress/registries/types/taxonomies";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../helpers/testAddon";

const stored = new Map<string, unknown>();

vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  getSiteOption: async (key: string, fallback: unknown) => stored.get(key) ?? fallback,
}));

const { archiveRequestFields } = await import("NextPress/routing/archiveRequestFields");

const capabilities = { manage: "m", edit: "m", delete: "m", assign: "m" };

const taxonomy = {
  name: "cat",
  slug: "category",
  pageTypes: [],
  routable: true,
  owner: "plugin:a",
  capabilities,
} as RegisteredTaxonomy;

beforeEach(() => {
  stored.set("taxonomySettings:cat", { "a:banner": "Welcome", "a:sneaky": "x" });
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [{ name: "cat", slug: "category", pageTypes: [], routable: true, capabilities }],
      taxonomyOptions: [{ taxonomy: "cat", key: "a:banner", type: "text" }],
      termOptions: [{ taxonomy: "cat", key: "a:color", type: "text" }],
    })
  );
});

afterEach(() => {
  stored.clear();
  nextpressRegistries.taxonomies.unregisterAddon("plugin:a");
});

test("the root archive fields hold the taxonomy options", async () => {
  const fields = await archiveRequestFields({ taxonomy, parents: [] });

  expect(fields).toEqual({
    taxonomyName: "cat",
    taxonomySlug: "category",
    taxonomyRoot: true,
    taxonomyOptions: { "a:banner": "Welcome" },
  });
});

test("a term archive's fields hold the taxonomy options beside the term options", async () => {
  const term = { id: 1, taxonomy: "cat", title: "News", slug: "news", options: { "a:color": "red" } };
  const fields = await archiveRequestFields({ taxonomy, term, parents: [] } as unknown as ArchiveTarget);

  expect(fields).toMatchObject({
    taxonomyRoot: false,
    termId: 1,
    termOptions: { "a:color": "red" },
    taxonomyOptions: { "a:banner": "Welcome" },
  });
});
