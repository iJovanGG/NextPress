import { afterEach, describe, expect, test } from "vitest";
import { isValidPagePath } from "NextPress/admin-addon-pages/adminPageRegistry";
import type { AdminMenuSubPage } from "NextPress/admin-menu/types/adminMenu";
import type { AddonType } from "NextPress/addons/types";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const pages = () => nextpressRegistries.adminPages;

// The registry lives on globalThis, so it survives between test files in one
// process. Every addon a test registers is dropped afterwards.
const registered = new Set<string>();

// Declares pages as subPages, which carry no required menuLabel -- routing
// never reads one, and it keeps each case to its paths.
function addon(name: string, paths: (string | AdminMenuSubPage)[], type: AddonType = "plugin") {
  const subPages = paths.map((p) => (typeof p === "string" ? { path: p } : p));
  return testAddon(name, { adminMenuSubPages: subPages }, { type });
}

// Registers only what findConflicts accepts, as the manager does.
function register(name: string, paths: (string | AdminMenuSubPage)[], type?: AddonType) {
  const declared = addon(name, paths, type);
  const conflicts = pages().findConflicts(declared);
  if (conflicts.length === 0) {
    registered.add(declared.key);
    pages().register(declared);
  }
  return conflicts;
}

const url = (path: string) => path.split("/");

afterEach(() => {
  for (const key of registered) pages().unregisterAddon(key);
  registered.clear();
});

// Blog's compiled shape: a page that is also a parent, a waypoint with no page
// of its own, and two parameterised leaves.
const BLOG = [
  "list",
  "list/new",
  "list/edit/[id]",
  "list/categories",
  "list/categories/[slug]",
];

describe("matching", () => {
  test("a literal path hits at depth", () => {
    register("blog", BLOG);
    expect(pages().match(url("blog/list/new"))?.page.key).toBe("blog/list/new");
  });

  test("an undeclared path misses", () => {
    register("blog", BLOG);
    expect(pages().match(url("blog/list/nope"))).toBeUndefined();
  });

  test("an unregistered addon misses", () => {
    expect(pages().match(url("ghost/list"))).toBeUndefined();
  });

  test("a [param] segment captures its value", () => {
    register("blog", BLOG);
    const match = pages().match(url("blog/list/edit/1"));

    expect(match?.page.path).toBe("list/edit/[id]");
    expect(match?.params).toEqual({ id: "1" });
  });

  test("a page may also be a parent", () => {
    register("blog", BLOG);

    expect(pages().match(url("blog/list"))?.page.path).toBe("list");
    expect(pages().match(url("blog/list/categories"))?.page.path).toBe("list/categories");
    expect(pages().match(url("blog/list/categories/tech"))?.params).toEqual({ slug: "tech" });
  });

  test("a waypoint carrying no page of its own is not matchable", () => {
    register("blog", BLOG);
    expect(pages().match(url("blog/list/edit"))).toBeUndefined();
  });

  test("a literal beats a [param] at the same position", () => {
    register("blog", ["edit/new", "edit/[id]"]);

    expect(pages().match(url("blog/edit/new"))?.page.path).toBe("edit/new");
    expect(pages().match(url("blog/edit/7"))?.page.path).toBe("edit/[id]");
  });

  test("the earlier literal wins between two [param] keys", () => {
    register("blog", ["edit/new/[x]", "edit/[id]/[x]"]);
    expect(pages().match(url("blog/edit/new/1"))?.page.path).toBe("edit/new/[x]");
  });

  test("a deeper literal page does not hide a [param] page", () => {
    register("blog", ["edit/new/confirm", "edit/[id]"]);

    expect(pages().match(url("blog/edit/new"))?.page.path).toBe("edit/[id]");
    expect(pages().match(url("blog/edit/new"))?.params).toEqual({ id: "new" });
  });

  test("an empty segment never binds a parameter", () => {
    register("blog", ["edit/[id]"]);
    expect(pages().match(["blog", "edit", ""])).toBeUndefined();
  });

  test("a trailing segment past a leaf misses", () => {
    register("blog", BLOG);
    expect(pages().match(url("blog/list/new/extra"))).toBeUndefined();
  });

  test("a URL naming a [param] key literally binds it as a value", () => {
    register("blog", ["edit/[id]"]);
    expect(pages().match(url("blog/edit/[id]"))?.params).toEqual({ id: "[id]" });
  });
});

describe("conflicts", () => {
  test("a duplicate path is rejected", () => {
    expect(register("blog", ["list", "list"])[0]).toContain("duplicate page path: list");
  });

  test("two parameter names for one shape are rejected", () => {
    expect(register("blog", ["edit/[id]", "edit/[slug]"])[0]).toContain(
      "conflicting parameter names"
    );
  });

  test("the same parameter name at several depths is fine", () => {
    expect(register("blog", ["edit/[id]", "edit/[id]/preview"])).toEqual([]);
    expect(pages().match(url("blog/edit/3/preview"))?.params).toEqual({ id: "3" });
  });

  test("an invalid path is rejected", () => {
    expect(register("blog", ["../escape"])[0]).toContain("invalid page path");
  });

  test("a rejected addon stores nothing", () => {
    register("blog", ["list", "list"]);
    expect(pages().match(url("blog/list"))).toBeUndefined();
  });

  test("a name core uses elsewhere in /cpanel is free", () => {
    expect(register("pages", ["list"])).toEqual([]);
  });

  test("a plugin and a theme of one name cannot both claim a page", () => {
    register("blog", ["list"]);
    expect(register("blog", ["list"], "theme")[0]).toContain('is already registered by "plugin:blog"');
  });

  test("they may share a name when their pages differ", () => {
    register("blog", ["list"]);
    expect(register("blog", ["settings"], "theme")).toEqual([]);
  });

  test("an addon's own pages never conflict with themselves", () => {
    register("blog", BLOG);
    expect(pages().findConflicts(addon("blog", BLOG))).toEqual([]);
  });
});

describe("registration", () => {
  test("unregistering drops one addon only", () => {
    register("blog", ["list"]);
    register("shop", ["items"]);

    pages().unregisterAddon("plugin:blog");
    registered.delete("plugin:blog");

    expect(pages().match(url("blog/list"))).toBeUndefined();
    expect(pages().match(url("shop/items"))?.page.path).toBe("items");
  });
});

describe("isValidPagePath", () => {
  test("accepts declared shapes", () => {
    for (const path of BLOG) expect(isValidPagePath(path)).toBe(true);
  });

  test("rejects traversal, slashes and malformed brackets", () => {
    for (const path of ["../x", "/list", "list/", "list//new", "ed[it", "[]"]) {
      expect(isValidPagePath(path)).toBe(false);
    }
  });
});
