import { afterEach, expect, test, vi } from "vitest";
import type { AffectedTargetTypes } from "NextPress/routing/targetTypeRegistry";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Registers and unregisters as the addon manager does: sync after a register,
// and read what an addon owned before unregistering it.

const capabilities = {
  manage: "manage_terms",
  edit: "manage_terms",
  delete: "manage_terms",
  assign: "manage_terms",
};

function ownedBy(name: string): AffectedTargetTypes {
  const owner = `plugin:${name}`;
  return {
    pageTypes: nextpressRegistries.pageTypes.ownedBy(owner).pageTypes.map((pageType) => pageType.name),
    taxonomies: nextpressRegistries.taxonomies.ownedBy(owner),
  };
}

function activatePostType() {
  nextpressRegistries.pageTypes.register(testAddon("types", {
    pageTypes: [{ name: "post", label: "Post", slug: "post" }],
    pageOptionGroups: [],
    pageOptions: [],
  }));
  return nextpressRegistries.targetTypes.sync(ownedBy("types"));
}

function activateCategory() {
  // The type may not be registered yet, which only logs a warning.
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  nextpressRegistries.taxonomies.register(testAddon("tax", { taxonomies: [
    { name: "category", routable: true, slug: "category", pageTypes: ["post"], capabilities },
  ] }));
  return nextpressRegistries.targetTypes.sync(ownedBy("tax"));
}

function deactivate(name: string) {
  const affected = ownedBy(name);
  nextpressRegistries.pageTypes.unregisterAddon(`plugin:${name}`);
  nextpressRegistries.taxonomies.unregisterAddon(`plugin:${name}`);
  return nextpressRegistries.targetTypes.sync(affected);
}

afterEach(() => {
  deactivate("types");
  deactivate("tax");
  vi.restoreAllMocks();
});

function statuses() {
  return {
    page: nextpressRegistries.targetTypes.isActive("pageType:post"),
    root: nextpressRegistries.targetTypes.isActive("pageTypeRoot:post"),
    term: nextpressRegistries.targetTypes.isActive("taxonomy:category"),
    pageTax: nextpressRegistries.targetTypes.isActive("pageTax:post:category"),
    fallback: nextpressRegistries.targetTypes.isActive("fallbackPageTax:post:category"),
  };
}

test("a type missing from the map is inactive", () => {
  expect(nextpressRegistries.targetTypes.isActive("pageType:nothing")).toBe(false);
});

test("type and taxonomy active: the page lives under its term", () => {
  activatePostType();
  activateCategory();

  expect(statuses()).toEqual({ page: true, root: true, term: true, pageTax: true, fallback: false });
});

test("a taxonomy registered before its type still gets the pair once the type arrives", () => {
  activateCategory();
  expect(statuses()).toMatchObject({ pageTax: false, fallback: false });

  activatePostType();
  expect(statuses()).toMatchObject({ pageTax: true, fallback: false });
});

test("the taxonomy deactivated: the page falls back to its type root", () => {
  activatePostType();
  activateCategory();
  deactivate("tax");

  expect(statuses()).toEqual({ page: true, root: true, term: false, pageTax: false, fallback: true });
});

test("the type deactivated: neither the term url nor the fallback serves", () => {
  activatePostType();
  activateCategory();
  deactivate("types");

  expect(statuses()).toEqual({ page: false, root: false, term: true, pageTax: false, fallback: false });
});

test("both deactivated: nothing is active", () => {
  activatePostType();
  activateCategory();
  deactivate("tax");
  deactivate("types");

  expect(statuses()).toEqual({ page: false, root: false, term: false, pageTax: false, fallback: false });
});

test("sync reports whether a status changed", () => {
  expect(activatePostType()).toBe(true);
  expect(nextpressRegistries.targetTypes.sync(ownedBy("types"))).toBe(false);
});

test("a page type's active target types follow the taxonomy", () => {
  activatePostType();
  activateCategory();
  expect(nextpressRegistries.targetTypes.activeForPageType("post").sort()).toEqual(["pageTax:post:category", "pageType:post"]);

  deactivate("tax");
  expect(nextpressRegistries.targetTypes.activeForPageType("post").sort()).toEqual([
    "fallbackPageTax:post:category",
    "pageType:post",
  ]);
});

test("a type name that prefixes another does not pick up its entries", () => {
  activatePostType();
  activateCategory();

  expect(nextpressRegistries.targetTypes.activeForPageType("pos")).toEqual([]);
});
