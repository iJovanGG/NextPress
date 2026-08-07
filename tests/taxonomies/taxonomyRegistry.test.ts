import { afterEach, expect, test, vi } from "vitest";
import type { TaxonomyDeclaration } from "NextPress/registries/types/taxonomies";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_TERM_OPTIONS } from "NextPress/taxonomies/coreTermOptions";
import { CORE_TAXONOMY_OPTIONS } from "NextPress/taxonomies/coreTaxonomyOptions";

const capabilities = {
  manage: "manage_terms",
  edit: "manage_terms",
  delete: "manage_terms",
  assign: "manage_terms",
};

function taxonomy(fields: Partial<TaxonomyDeclaration> & { name: string }): TaxonomyDeclaration {
  return { pageTypes: ["post"], slug: fields.name, capabilities, ...fields };
}

function registerPostType() {
  nextpressRegistries.pageTypes.register(testAddon("types", {
    pageTypes: [{ name: "post", label: "Post", pluralLabel: "Posts", slug: "post" }],
    pageOptionGroups: [],
    pageOptions: [],
  }));
}

afterEach(() => {
  nextpressRegistries.taxonomies.unregisterAddon("plugin:a");
  nextpressRegistries.taxonomies.unregisterAddon("plugin:b");
  nextpressRegistries.pageTypes.unregisterAddon("plugin:types");
  nextpressRegistries.specialPages.unregisterAddon("plugin:sp");
  vi.restoreAllMocks();
});

test("a taxonomy's options are its own and those declared for every taxonomy", () => {
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [taxonomy({ name: "cat" }), taxonomy({ name: "tag" })],
      termOptions: [
        { taxonomy: "cat", key: "a:color", type: "text" },
        { taxonomy: "tag", key: "a:icon", type: "text" },
        { taxonomy: "*", key: "a:note", type: "text" },
      ],
    })
  );

  const keys = (name: string) => nextpressRegistries.taxonomies.optionsFor(name).map((option) => option.key);
  expect(keys("cat")).toEqual(["a:color", "a:note"]);
  expect(keys("tag")).toEqual(["a:icon", "a:note"]);
});

test("a bad repeater term option is dropped with a warning", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [taxonomy({ name: "cat" })],
      termOptions: [
        { taxonomy: "cat", key: "a:slides", type: "repeater", fields: [{ key: "nested", type: "repeater", fields: [] }] },
      ] as never,
    })
  );

  expect(nextpressRegistries.taxonomies.optionsFor("cat")).toEqual([]);
  expect(warn).toHaveBeenCalled();
});

test("unregistering the addon removes its options", () => {
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [taxonomy({ name: "cat" })],
      termOptions: [{ taxonomy: "cat", key: "a:color", type: "text" }],
    })
  );
  nextpressRegistries.taxonomies.unregisterAddon("plugin:a");

  expect(nextpressRegistries.taxonomies.optionsFor("cat")).toEqual([]);
});

test("a routableOnly option applies to a routable taxonomy only", () => {
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [taxonomy({ name: "cat", routable: true }), taxonomy({ name: "flat" })],
      termOptions: [
        { taxonomy: "*", key: "a:seo", type: "text", routableOnly: true },
        { taxonomy: "*", key: "a:note", type: "text" },
      ],
    })
  );

  const keys = (name: string) => nextpressRegistries.taxonomies.optionsFor(name).map((option) => option.key);
  expect(keys("cat")).toEqual(["a:seo", "a:note"]);
  expect(keys("flat")).toEqual(["a:note"]);
});

test("core declares the page SEO fields as term options in an SEO category", () => {
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [taxonomy({ name: "cat", routable: true })],
      termOptions: CORE_TERM_OPTIONS,
    })
  );

  const options = nextpressRegistries.taxonomies.optionsFor("cat");
  const keys = options.map((option) => option.key);
  expect(keys).toContain("core:metaDescription");
  expect(keys).toContain("core:twitterImage");
  expect(keys).not.toContain("core:featuredImage");
  expect(options.every((option) => option.category === "SEO")).toBe(true);
});

test("a taxonomy's own options are its own and those declared for every taxonomy, apart from term options", () => {
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [taxonomy({ name: "cat", routable: true }), taxonomy({ name: "tag" })],
      taxonomyOptions: [
        { taxonomy: "cat", key: "a:banner", type: "text" },
        { taxonomy: "tag", key: "a:icon", type: "text" },
        { taxonomy: "*", key: "a:note", type: "text" },
        { taxonomy: "*", key: "a:seo", type: "text", routableOnly: true },
      ],
      termOptions: [{ taxonomy: "cat", key: "a:color", type: "text" }],
    })
  );

  const keys = (name: string) =>
    nextpressRegistries.taxonomies.taxonomyOptionsFor(name).map((option) => option.key);
  expect(keys("cat")).toEqual(["a:banner", "a:note", "a:seo"]);
  expect(keys("tag")).toEqual(["a:icon", "a:note"]);
});

test("unregistering the addon removes its taxonomy options", () => {
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [taxonomy({ name: "cat" })],
      taxonomyOptions: [{ taxonomy: "cat", key: "a:banner", type: "text" }],
    })
  );
  nextpressRegistries.taxonomies.unregisterAddon("plugin:a");

  expect(nextpressRegistries.taxonomies.taxonomyOptionsFor("cat")).toEqual([]);
});

test("a bad repeater taxonomy option is dropped with a warning", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [taxonomy({ name: "cat" })],
      taxonomyOptions: [
        { taxonomy: "cat", key: "a:slides", type: "repeater", fields: [{ key: "nested", type: "repeater", fields: [] }] },
      ] as never,
    })
  );

  expect(nextpressRegistries.taxonomies.taxonomyOptionsFor("cat")).toEqual([]);
  expect(warn).toHaveBeenCalled();
});

test("options nested in a stale manifest's taxonomy do not reach the registry", () => {
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [
        { ...taxonomy({ name: "cat" }), termOptions: [{ key: "a:color", type: "text" }], taxonomyOptions: [{ key: "a:banner", type: "text" }] },
      ],
    })
  );

  expect(nextpressRegistries.taxonomies.get("cat")).not.toHaveProperty("termOptions");
  expect(nextpressRegistries.taxonomies.get("cat")).not.toHaveProperty("taxonomyOptions");
  expect(nextpressRegistries.taxonomies.taxonomyOptionsFor("cat")).toEqual([]);
});

test("core declares the Title field, then the SEO fields, as taxonomy options", () => {
  nextpressRegistries.taxonomies.register(
    testAddon("a", {
      taxonomies: [taxonomy({ name: "cat", routable: true })],
      taxonomyOptions: CORE_TAXONOMY_OPTIONS,
    })
  );

  const options = nextpressRegistries.taxonomies.taxonomyOptionsFor("cat");
  expect(options[0]).toMatchObject({ key: "core:archiveTitle", category: "Title" });
  expect(options.slice(1).every((option) => option.category === "SEO")).toBe(true);
  expect(options.map((option) => option.key)).toContain("core:metaDescription");
  expect(options.map((option) => option.key)).not.toContain("core:featuredImage");
});

test("every taxonomy needs a valid slug, unique in the manifest", () => {
  const reasons = nextpressRegistries.taxonomies.findConflicts(
    testAddon("a", {
      taxonomies: [
        taxonomy({ name: "cat", routable: true, slug: undefined }),
        taxonomy({ name: "flat", slug: "a b" }),
        taxonomy({ name: "tag", routable: true, slug: "x" }),
        taxonomy({ name: "tag2", slug: "x" }),
        taxonomy({ name: "ok" }),
      ],
    })
  );

  expect(reasons).toEqual([
    'taxonomy "cat" needs a slug of letters, digits, "-" or "_"',
    'taxonomy "flat" needs a slug of letters, digits, "-" or "_"',
    "duplicate taxonomy slug: x",
  ]);
});

test("a slug that a static route, app or public holds is refused", () => {
  nextpressRegistries.specialPages.register(
    testAddon("sp", { specialPages: [{ name: "signin", label: "Sign in", staticRoute: "/signin" }] })
  );

  const reasons = nextpressRegistries.taxonomies.findConflicts(
    testAddon("a", {
      taxonomies: [
        taxonomy({ name: "signin" }),
        taxonomy({ name: "api" }),
        taxonomy({ name: "nextpress" }),
        taxonomy({ name: "tag" }),
      ],
    })
  );

  expect(reasons).toEqual([
    'taxonomy slug "signin" is reserved',
    'taxonomy slug "api" is reserved',
    'taxonomy slug "nextpress" is reserved',
  ]);
});

test("a name or slug another owner holds is found", () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  nextpressRegistries.taxonomies.register(testAddon("a", { taxonomies: [taxonomy({ name: "cat", slug: "category" })] }));

  const claim = (owner: string) =>
    nextpressRegistries.taxonomies.findConflicts(
      testAddon(owner, { taxonomies: [taxonomy({ name: "cat" })] })
    );
  expect(claim("b")).toEqual(['taxonomy "cat" is already registered']);
  expect(claim("a")).toEqual([]);
  expect(nextpressRegistries.taxonomies.findBySlug("category")?.owner).toBe("plugin:a");
});

test("a taxonomy of one page type is a sub page of that type's item", () => {
  registerPostType();
  nextpressRegistries.taxonomies.register(testAddon("a", { taxonomies: [taxonomy({ name: "cat", pluralLabel: "Categories" })] }));

  const posts = nextpressRegistries.adminMenu.nodes().find((node) => node.key === "pages:post");
  expect(posts?.children.map((child) => [child.label, child.href])).toContainEqual([
    "Categories",
    "/cpanel/taxonomies/cat",
  ]);
});

test("a taxonomy of several page types gets its own item", () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  nextpressRegistries.taxonomies.register(testAddon("a", { taxonomies: [taxonomy({ name: "tag", label: "Tag", pageTypes: ["post", "page"] })] }));

  const item = nextpressRegistries.adminMenu.nodes().find((node) => node.key === "taxonomies:tag");
  expect(item?.href).toBe("/cpanel/taxonomies/tag");
  expect(item?.children.map((child) => child.label)).toEqual(["All Tag", "Add New"]);
});

test("a single unregistered page type keeps the taxonomy as an orphan until it arrives", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  nextpressRegistries.taxonomies.register(testAddon("a", { taxonomies: [taxonomy({ name: "cat" })] }));

  expect(warn).toHaveBeenCalledWith(expect.stringContaining('page type "post"'));
  expect(nextpressRegistries.adminMenu.orphanedSubPages().some((page) => page.href === "/cpanel/taxonomies/cat")).toBe(true);

  registerPostType();
  expect(nextpressRegistries.adminMenu.orphanedSubPages().some((page) => page.href === "/cpanel/taxonomies/cat")).toBe(false);
});
