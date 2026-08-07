import { afterEach, beforeEach, expect, test } from "vitest";
import { forbiddenPageSlugs } from "NextPress/helpers/forbiddenSlugs";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "./testAddon";

const specialPages = nextpressRegistries.specialPages;
const slugs = () => specialPages.staticRouteSlugs();

beforeEach(() => {
  specialPages.unregisterAddon("plugin:sp");
  specialPages.register(
    testAddon("sp", { specialPages: [{ name: "signin", label: "Sign in", staticRoute: "/signin" }] })
  );
});
afterEach(() => specialPages.unregisterAddon("plugin:sp"));

test.each(["signin", "cpanel", "nextpress", "_next", "actions"])("a core page cannot take %s", (slug) => {
  expect(forbiddenPageSlugs(slugs(), CORE_PAGE_TYPE).has(slug)).toBe(true);
});

test("a core page can take a free slug", () => {
  expect(forbiddenPageSlugs(slugs(), CORE_PAGE_TYPE).has("about")).toBe(false);
});

test("a page of another type sits under its prefix, so no slug is forbidden", () => {
  expect(forbiddenPageSlugs(slugs(), "blogPost").size).toBe(0);
});
