import { afterEach, beforeEach, expect, test } from "vitest";
import {
  mergeTermOptions,
  TermOptionError,
  termOptionValuesFor,
} from "NextPress/taxonomies/termOptionValues";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const capabilities = {
  manage: "manage_terms",
  edit: "manage_terms",
  delete: "manage_terms",
  assign: "manage_terms",
};

beforeEach(() => {
  nextpressRegistries.taxonomies.register(
    testAddon("blog", {
      taxonomies: [{ name: "category", slug: "category", pageTypes: [], capabilities }],
      termOptions: [
        { taxonomy: "category", key: "blog:color", type: "text", maxLength: 7, default: "#000" },
        { taxonomy: "category", key: "blog:featured", type: "boolean" },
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

test("values are the stored ones over the defaults", () => {
  expect(termOptionValuesFor("category", {})["blog:color"]).toBe("#000");
  expect(termOptionValuesFor("category", { "blog:color": "#fff" })["blog:color"]).toBe("#fff");
});

test("a hidden-type option, an undeclared key and a condition-hidden option are left out", () => {
  const stored = { "blog:internal": 1, "blog:sneaky": 2, "blog:banner": "x" };

  expect(termOptionValuesFor("category", stored)).toEqual({ "blog:color": "#000" });
  expect(termOptionValuesFor("category", { ...stored, "blog:featured": true })["blog:banner"]).toBe("x");
});

test("an undeclared key is dropped and a stored one stays", () => {
  const merged = mergeTermOptions("category", { "other:keep": 1 }, { "blog:featured": true, "blog:sneaky": "evil" });

  expect(merged).toEqual({ "other:keep": 1, "blog:featured": true });
});

test("a taxonomy declaring nothing writes nothing", () => {
  expect(mergeTermOptions("unknown", { "a:b": 1 }, { "blog:featured": true })).toEqual({ "a:b": 1 });
});

test("an invalid value is rejected with the option's key", () => {
  expect(() => mergeTermOptions("category", {}, { "blog:color": "too long a value" })).toThrow(TermOptionError);
});

test("an option its condition hides is neither written nor validated", () => {
  const merged = mergeTermOptions("category", { "blog:banner": "old" }, { "blog:banner": "far too long" });

  expect(merged["blog:banner"]).toBe("old");
});

test("a condition reads the submitted values", () => {
  const merged = mergeTermOptions("category", {}, { "blog:featured": true, "blog:banner": "ok" });

  expect(merged["blog:banner"]).toBe("ok");
});

test("no submitted values leaves the stored ones", () => {
  const stored = { "blog:color": "#abc" };

  expect(mergeTermOptions("category", stored, undefined)).toBe(stored);
});
