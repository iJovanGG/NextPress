import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../helpers/testAddon";

const stored = new Map<string, unknown>();

vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  getSiteOption: async (key: string, fallback: unknown) => stored.get(key) ?? fallback,
  updateSiteOption: async (key: string, value: unknown) => void stored.set(key, value),
}));

const { getTaxonomyOptions, saveTaxonomyOptions } = await import("NextPress/taxonomies/taxonomyOptionValues");

const capabilities = {
  manage: "manage_terms",
  edit: "manage_terms",
  delete: "manage_terms",
  assign: "manage_terms",
};

const KEY = "taxonomySettings:category";

beforeEach(() => {
  stored.clear();
  nextpressRegistries.taxonomies.register(
    testAddon("blog", {
      taxonomies: [{ name: "category", slug: "category", pageTypes: [], capabilities }],
      taxonomyOptions: [
        { taxonomy: "category", key: "blog:color", type: "text", maxLength: 7, default: "#000" },
        { taxonomy: "category", key: "blog:featured", type: "boolean" },
        { taxonomy: "category", key: "blog:visible", type: "boolean", default: true },
        {
          taxonomy: "category",
          key: "blog:banner",
          type: "text",
          maxLength: 5,
          condition: { terms: [{ name: "blog:featured", value: true }] },
        },
        { taxonomy: "category", key: "blog:internal", type: "hidden" },
      ],
    })
  );
});

afterEach(() => nextpressRegistries.taxonomies.unregisterAddon("plugin:blog"));

test("the active options are the stored values over the defaults", async () => {
  expect(await getTaxonomyOptions("category")).toEqual({ "blog:color": "#000", "blog:visible": true });

  stored.set(KEY, { "blog:color": "#fff" });
  expect((await getTaxonomyOptions("category"))["blog:color"]).toBe("#fff");
});

test("a hidden-type option, an undeclared key and a condition-hidden option are left out", async () => {
  stored.set(KEY, { "blog:internal": 1, "blog:sneaky": 2, "blog:banner": "x" });

  expect(await getTaxonomyOptions("category")).toEqual({ "blog:color": "#000", "blog:visible": true });

  stored.set(KEY, { "blog:featured": true, "blog:banner": "x" });
  expect((await getTaxonomyOptions("category"))["blog:banner"]).toBe("x");
});

test("a taxonomy declaring nothing has no active options", async () => {
  stored.set("taxonomySettings:unknown", { "blog:color": "#fff" });

  expect(await getTaxonomyOptions("unknown")).toEqual({});
});

test("saving writes the values under the taxonomy's settings key", async () => {
  const result = await saveTaxonomyOptions("category", { "blog:color": "#abc" });

  expect(result).toEqual({ ok: true });
  expect(stored.get(KEY)).toEqual({ "blog:color": "#abc" });
});

test("a cleared field removes its key", async () => {
  stored.set(KEY, { "blog:color": "#abc", "blog:featured": true });

  await saveTaxonomyOptions("category", { "blog:color": "", "blog:featured": false });

  expect(stored.get(KEY)).toEqual({});
});

test("an empty value and a null value clear a field", async () => {
  stored.set(KEY, { "blog:color": "#abc" });

  await saveTaxonomyOptions("category", { "blog:color": null });

  expect(stored.get(KEY)).toEqual({});
});

test("an unchecked box with a default of true is stored, so the default does not win", async () => {
  await saveTaxonomyOptions("category", { "blog:visible": false });

  expect(stored.get(KEY)).toEqual({ "blog:visible": false });
});

test("a stored key with no declaration stays", async () => {
  stored.set(KEY, { "other:keep": 1 });

  await saveTaxonomyOptions("category", { "blog:color": "#abc", "blog:sneaky": "evil" });

  expect(stored.get(KEY)).toEqual({ "other:keep": 1, "blog:color": "#abc" });
});

test("a value for a field the form did not send stays", async () => {
  stored.set(KEY, { "blog:color": "#abc" });

  await saveTaxonomyOptions("category", { "blog:featured": true });

  expect(stored.get(KEY)).toEqual({ "blog:color": "#abc", "blog:featured": true });
});

test("a field its condition hides is neither written, validated nor cleared", async () => {
  stored.set(KEY, { "blog:banner": "old" });

  const result = await saveTaxonomyOptions("category", { "blog:banner": "far too long" });
  expect(result).toEqual({ ok: true });

  await saveTaxonomyOptions("category", { "blog:banner": null });
  expect(stored.get(KEY)).toEqual({ "blog:banner": "old" });
});

test("a condition reads the submitted values", async () => {
  await saveTaxonomyOptions("category", { "blog:featured": true, "blog:banner": "ok" });

  expect(stored.get(KEY)).toEqual({ "blog:featured": true, "blog:banner": "ok" });
});

test("an invalid value stops the whole save and names the field", async () => {
  stored.set(KEY, { "blog:featured": false });

  const result = await saveTaxonomyOptions("category", { "blog:featured": true, "blog:color": "too long a value" });

  expect(result).toMatchObject({ ok: false });
  expect(result.ok === false && result.error).toContain("blog:color");
  expect(stored.get(KEY)).toEqual({ "blog:featured": false });
});

test("a condition reads the default of a field that the same save cleared", async () => {
  nextpressRegistries.taxonomies.register(
    testAddon("dep", {
      taxonomies: [{ name: "dep", slug: "dep", pageTypes: [], capabilities }],
      taxonomyOptions: [
        { taxonomy: "dep", key: "dep:mode", type: "text", default: "on" },
        {
          taxonomy: "dep",
          key: "dep:extra",
          type: "text",
          condition: { terms: [{ name: "dep:mode", value: "on" }] },
        },
      ],
    })
  );

  await saveTaxonomyOptions("dep", { "dep:mode": "", "dep:extra": "x" });
  nextpressRegistries.taxonomies.unregisterAddon("plugin:dep");

  expect(stored.get("taxonomySettings:dep")).toEqual({ "dep:extra": "x" });
});
