import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { testAddon } from "../helpers/testAddon";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { PageOptionDeclaration } from "NextPress/registries/types/pageTypes";

// The registry lives on globalThis, so it survives between test files in one
// process. Cleared per test rather than per file.
function reset() {
  for (const pageType of nextpressRegistries.pageTypes.declared()) nextpressRegistries.pageTypes.unregisterAddon(pageType.owner);
}

beforeEach(reset);

describe("paths", () => {
  beforeEach(() => {
    nextpressRegistries.pageTypes.register(testAddon("core", {
      pageTypes: [{ name: "page" }],
      pageOptionGroups: [],
      pageOptions: [],
    }));
    nextpressRegistries.pageTypes.register(testAddon("blog", {
      pageTypes: [{ name: "blogPost", slug: "post" }],
      pageOptionGroups: [],
      pageOptions: [],
    }));
  });

  test.each([
    ["page", "about", "about"],
    ["blogPost", "hello", "post/hello"],
  ])("a %s slugged %s is served at %s", (pageType, slug, path) => {
    expect(nextpressRegistries.pageTypes.pagePath(pageType, slug)).toBe(path);
  });

  test("an unknown type has no prefix to add", () => {
    expect(nextpressRegistries.pageTypes.pagePath("nope", "x")).toBe("x");
  });

  test("a type is found by its slug -- activation refuses a second type claiming it", () => {
    expect(nextpressRegistries.pageTypes.findBySlug("post")?.name).toBe("blogPost");
    expect(nextpressRegistries.pageTypes.findBySlug("hello")).toBeUndefined();
  });
});

describe("option resolution", () => {
  beforeEach(() => {
    nextpressRegistries.pageTypes.register(testAddon("core", {
      pageTypes: [{ name: "page" }],
      pageOptionGroups: [],
      pageOptions: [],
    }));
    nextpressRegistries.pageTypes.register(testAddon("blog", {
      pageTypes: [{ name: "blogPost" }],
      pageOptionGroups: [
        { pageType: "blogPost", name: "seo", label: "SEO" },
      ],
      pageOptions: [
        {
          pageType: "blogPost",
          group: "seo",
          key: "metaTitle",
          type: "text",
        },
      ],
    }));
    // Targets every type at once.
    nextpressRegistries.pageTypes.register(testAddon("audit", {
      pageTypes: [],
      pageOptionGroups: [
        { pageType: "*", name: "audit", label: "Audit" },
      ],
      pageOptions: [
        {
          pageType: "*",
          group: "audit",
          key: "reviewedBy",
          type: "text",
        },
        { pageType: "*", key: "internal", type: "boolean" },
      ],
    }));
  });

  test("a wildcard group reaches every type", () => {
    for (const type of ["blogPost", "page"]) {
      expect(nextpressRegistries.pageTypes.optionsFor(type).groups.map((group) => group.name)).toContain("audit");
    }
  });

  test("a type's own group stays on it", () => {
    expect(nextpressRegistries.pageTypes.optionsFor("blogPost").groups.map((g) => g.name)).toContain("seo");
    expect(nextpressRegistries.pageTypes.optionsFor("page").groups.map((g) => g.name)).not.toContain("seo");
  });

  test("an ungrouped wildcard option renders beside the built-ins", () => {
    for (const type of ["blogPost", "page"]) {
      expect(nextpressRegistries.pageTypes.optionsFor(type).ungrouped.map((o) => o.key)).toContain("internal");
    }
  });

  test("a wildcard option lands in its own tab", () => {
    const audit = nextpressRegistries.pageTypes.optionsFor("blogPost").groups.find((g) => g.name === "audit");
    expect(audit?.fields.map((field) => field.key)).toContain("reviewedBy");
  });

  // Targeting is resolved when options are read, not when they are registered.
  test("a wildcard reaches a type declared after it", () => {
    nextpressRegistries.pageTypes.register(testAddon("late", {
      pageTypes: [{ name: "product" }],
      pageOptionGroups: [],
      pageOptions: [],
    }));

    expect(nextpressRegistries.pageTypes.optionsFor("product").ungrouped.map((o) => o.key)).toContain("internal");
  });
});

describe("repeater declaration check", () => {
  afterEach(() => vi.restoreAllMocks());

  function registerWithOption(option: PageOptionDeclaration) {
    nextpressRegistries.pageTypes.register(testAddon("blog", {
      pageTypes: [{ name: "blogPost" }],
      pageOptionGroups: [],
      pageOptions: [option],
    }));
    return nextpressRegistries.pageTypes.optionsFor("blogPost").ungrouped;
  }

  test("a valid repeater page option is kept", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const options = registerWithOption({
      pageType: "blogPost",
      key: "slides",
      type: "repeater",
      fields: [{ key: "heading", type: "text" }],
    } as unknown as PageOptionDeclaration);

    expect(options.map((option) => option.key)).toContain("slides");
    expect(warn).not.toHaveBeenCalled();
  });

  test("a bad repeater page option is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const options = registerWithOption({
      pageType: "blogPost",
      key: "slides",
      type: "repeater",
      fields: [{ key: "nested", type: "repeater", fields: [] }],
    } as unknown as PageOptionDeclaration);

    expect(options.map((option) => option.key)).not.toContain("slides");
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("layout templates", () => {
  const pageTypes = nextpressRegistries.pageTypes;

  beforeEach(() => {
    for (const entry of pageTypes.templates()) pageTypes.unregisterAddon(entry.owner);
  });

  function layouts(): string[] {
    return pageTypes.templates().map((entry) => `${entry.pageType}:${entry.type}`).sort();
  }

  test("each registered type gets one layout entry", () => {
    nextpressRegistries.pageTypes.register(testAddon("blog", {
      pageTypes: [{ name: "blogPost" }, { name: "event" }],
    }));

    expect(layouts()).toEqual(["blogPost:layout", "event:layout"]);
  });

  test("a declared layout default is read and compiled into the entry", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "np-layout-entry-"));
    const key = "container-0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
    writeFileSync(path.join(dir, "layout.json"), JSON.stringify([{ key, elementId: "container", props: {}, settings: {}, children: [] }]));
    writeFileSync(path.join(dir, "layout.styles.json"), JSON.stringify({ viewports: { desktop: { [key]: { padding: { value: { default: { top: 10 } } } } } } }));

    nextpressRegistries.pageTypes.register(testAddon("blog", {
      pageTypes: [{ name: "blogPost", layout: { content: "layout.json", styles: "layout.styles.json" } }],
    }, { dir }));
    rmSync(dir, { recursive: true, force: true });

    const loaded = pageTypes.layout("blogPost")?.loadedDefault;
    const renewedKey = loaded?.content[0].key ?? "";
    expect(loaded?.content.map((entry) => entry.elementId)).toEqual(["blog:container"]);
    expect(renewedKey).not.toBe(key);
    expect(loaded?.css).toBe(`.${nodeClass(renewedKey)}{padding-top:10px}`);
  });

  test("unregistering an addon removes its entries and leaves the others", () => {
    nextpressRegistries.pageTypes.register(testAddon("core", { pageTypes: [{ name: "page" }] }));
    nextpressRegistries.pageTypes.register(testAddon("blog", { pageTypes: [{ name: "blogPost" }] }));

    nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");

    expect(layouts()).toEqual(["page:layout"]);
  });
});

describe("forbidden slugs", () => {
  beforeEach(() => {
    nextpressRegistries.specialPages.unregisterAddon("plugin:sp");
    nextpressRegistries.specialPages.register(
      testAddon("sp", { specialPages: [{ name: "signin", label: "Sign in", staticRoute: "/signin" }] })
    );
    return () => nextpressRegistries.specialPages.unregisterAddon("plugin:sp");
  });

  const conflictsOf = (slug: string) =>
    nextpressRegistries.pageTypes.findConflicts(
      testAddon("blog", { pageTypes: [{ name: "blogPost", slug }], pageOptionGroups: [], pageOptions: [] })
    );

  test.each([
    ["a static route", "signin"],
    ["an app folder", "cpanel"],
    ["a public folder", "nextpress"],
    ["the Next.js build path", "_next"],
  ])("refuses %s", (_label, slug) => {
    expect(conflictsOf(slug)).toEqual([`page type slug "${slug}" is reserved`]);
  });

  test("ignores the dynamic segment folder of app", () => {
    expect(conflictsOf("post")).toEqual([]);
  });
});
