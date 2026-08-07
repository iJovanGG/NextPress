import { expect, test, vi } from "vitest";

vi.mock("NextPress/registries/nextpressRegistries", () => ({
  nextpressRegistries: {
    pageTypes: {
      declared: () => [
        { name: "page", label: "Page", owner: "core" },
        { name: "event", owner: "events" },
      ],
    },
    taxonomies: {
      values: () => [{ name: "category", label: "Category", owner: "core", slug: "category" }],
    },
  },
}));

import { listPageTypes, listTaxonomies } from "NextPress/methods/registeredLists";

test("page types list their name, label and owner, and the label falls back to the name", () => {
  expect(listPageTypes()).toEqual([
    { name: "page", label: "Page", owner: "core" },
    { name: "event", label: "event", owner: "events" },
  ]);
});

test("taxonomies list their name, label and owner", () => {
  expect(listTaxonomies()).toEqual([{ name: "category", label: "Category", owner: "core" }]);
});
