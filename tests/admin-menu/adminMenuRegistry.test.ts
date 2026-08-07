import { afterEach, describe, expect, test, vi } from "vitest";
import { CORE_KEY } from "NextPress/addons/types";
import {
  projectAdminMenuDeclarations,
  type AdminMenuPageDecl,
  type AdminMenuSubPageDecl,
} from "NextPress/admin-menu/adminMenuRegistry";
import { PREDEFINED_ICONS } from "NextPress/icons/predefinedIcons";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The registry lives on globalThis, so it survives between test files in one
// process. Every owner a test registers is dropped afterwards.
const owners = new Set<string>();

function register(
  owner: string,
  pages: AdminMenuPageDecl[],
  subPages: AdminMenuSubPageDecl[] = []
): void {
  owners.add(owner);
  nextpressRegistries.adminMenu.addPages(owner, pages, subPages);
}

afterEach(() => {
  for (const owner of owners) nextpressRegistries.adminMenu.removeOwner(owner);
  owners.clear();
});

const page = (key: string, order?: number): AdminMenuPageDecl => ({
  key,
  label: key,
  href: `/cpanel/${key}`,
  order,
});

const keysOf = () => nextpressRegistries.adminMenu.nodes().map((node) => node.key);

// Collisions and orphans are warned about, not returned.
function warnings(run: () => void): string[] {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    run();
    return warn.mock.calls.map((call) => String(call[0]));
  } finally {
    warn.mockRestore();
  }
}

describe("ordering", () => {
  test("sorts on order, not registration", () => {
    register("a", [page("last", 90), page("first", 10)]);
    expect(keysOf()).toEqual(["first", "last"]);
  });

  test("an entry with no order sorts after core's spaced defaults", () => {
    register(CORE_KEY, [page("options", 60)]);
    register("addon", [page("blog")]);
    expect(keysOf()).toEqual(["options", "blog"]);
  });

  // The bug this change exists to fix: load order is database order, so a
  // tie resolved by registration order made the menu differ between boots.
  test("ties break on the key, so registration order cannot matter", () => {
    register("x", [page("zebra", 10)]);
    register("y", [page("alpha", 10)]);
    const forwards = keysOf();

    for (const owner of owners) nextpressRegistries.adminMenu.removeOwner(owner);
    owners.clear();

    register("y", [page("alpha", 10)]);
    register("x", [page("zebra", 10)]);

    expect(keysOf()).toEqual(forwards);
    expect(forwards).toEqual(["alpha", "zebra"]);
  });

  test("subPages sort on their own scale within a parent", () => {
    register("a", [page("blog", 10)], [
      { parentKey: "blog", label: "second", href: "/b/2", order: 20 },
      { parentKey: "blog", label: "first", href: "/b/1", order: 10 },
    ]);
    expect(nextpressRegistries.adminMenu.nodes()[0].children.map((c) => c.label)).toEqual([
      "first",
      "second",
    ]);
  });
});

describe("attachment", () => {
  test("a subPage attaches to another owner's page", () => {
    register(CORE_KEY, [page("options", 60)]);
    register("blog", [], [
      { parentKey: "options", label: "Blog", href: "/cpanel/blog/settings" },
    ]);

    const options = nextpressRegistries.adminMenu.nodes().find((node) => node.key === "options");
    expect(options?.children.map((c) => c.label)).toEqual(["Blog"]);
  });

  test("a subPage with no label is routable but never listed", () => {
    register("a", [page("blog", 10)], [
      { parentKey: "blog", label: "", href: "/cpanel/blog/edit" },
    ]);
    expect(nextpressRegistries.adminMenu.nodes()[0].children).toEqual([]);
  });
});

describe("orphans", () => {
  test("a subPage naming no live parent is held, not shown", () => {
    warnings(() =>
      register("blog", [], [
        { parentKey: "missing", label: "Blog", href: "/cpanel/blog/settings" },
      ])
    );

    expect(nextpressRegistries.adminMenu.nodes()).toEqual([]);
    expect(nextpressRegistries.adminMenu.orphanedSubPages().map((s) => s.label)).toEqual(["Blog"]);
  });

  test("it is adopted once the parent registers, whatever the order", () => {
    warnings(() =>
      register("blog", [], [
        { parentKey: "options", label: "Blog", href: "/cpanel/blog/settings" },
      ])
    );
    expect(nextpressRegistries.adminMenu.orphanedSubPages()).toHaveLength(1);

    register(CORE_KEY, [page("options", 60)]);

    expect(nextpressRegistries.adminMenu.orphanedSubPages()).toEqual([]);
    expect(nextpressRegistries.adminMenu.nodes()[0].children.map((c) => c.label)).toEqual(["Blog"]);
  });

  // Removal keys on owner, so a node has to be found wherever it landed --
  // including under a parent someone else owns.
  test("an owner takes its contributed children with it", () => {
    register(CORE_KEY, [page("options", 60)]);
    register("blog", [], [
      { parentKey: "options", label: "Blog", href: "/cpanel/blog/settings" },
    ]);
    expect(nextpressRegistries.adminMenu.nodes()[0].children).toHaveLength(1);

    nextpressRegistries.adminMenu.removeOwner("blog");
    owners.delete("blog");

    expect(nextpressRegistries.adminMenu.nodes()[0].children).toEqual([]);
    expect(nextpressRegistries.adminMenu.orphanedSubPages()).toEqual([]);
  });

  test("deactivating the parent re-orphans its adopted children", () => {
    register(CORE_KEY, [page("options", 60)]);
    register("blog", [], [
      { parentKey: "options", label: "Blog", href: "/cpanel/blog/settings" },
    ]);
    expect(nextpressRegistries.adminMenu.orphanedSubPages()).toEqual([]);

    nextpressRegistries.adminMenu.removeOwner(CORE_KEY);
    owners.delete(CORE_KEY);

    expect(nextpressRegistries.adminMenu.nodes()).toEqual([]);
    expect(nextpressRegistries.adminMenu.orphanedSubPages()).toHaveLength(1);
  });
});

describe("collisions", () => {
  test("the second claim on a key is reported and dropped", () => {
    register("first", [page("shop", 10)]);
    const logged = warnings(() =>
      register("second", [{ ...page("shop", 20), label: "Other" }])
    );

    expect(keysOf()).toEqual(["shop"]);
    expect(nextpressRegistries.adminMenu.nodes()[0].label).toBe("shop");
    expect(logged.join(" ")).toContain(
      'adminMenuKey already taken by "first": shop'
    );
  });

  // Core registers from instrumentation before addonManager.init(), so it
  // always claims first in practice.
  test("an addon claiming a key core already holds loses", () => {
    register(CORE_KEY, [page("options", 60)]);
    const logged = warnings(() => register("addon", [page("options", 10)]));

    expect(nextpressRegistries.adminMenu.nodes()[0].owner).toBe(CORE_KEY);
    expect(logged.join(" ")).toContain(
      "adminMenuKey is reserved by core: options"
    );
  });
});

describe("capability pruning", () => {
  test("a denied branch is absent, not hidden", () => {
    register("a", [
      { ...page("open", 10) },
      { ...page("gated", 20), capability: "manage_shop" },
    ]);

    const visible = nextpressRegistries.adminMenu.menuFor((cap) => !cap);
    expect(visible.map((i) => i.label)).toEqual(["open"]);
  });

  test("what crosses to the client carries no capability or key", () => {
    register("a", [{ ...page("blog", 10), capability: "edit_posts" }]);

    const [item] = nextpressRegistries.adminMenu.menuFor(() => true);
    expect(Object.keys(item).sort()).toEqual(["children", "href", "label"]);
  });
});

describe("icons", () => {
  test("a bare name reaches the client as the predefined SVG", () => {
    register("a", [{ ...page("blog", 10), icon: "pencil" }]);
    expect(nextpressRegistries.adminMenu.menuFor()[0].icon).toBe(PREDEFINED_ICONS.pencil);
  });

  test("an icon: name is the same as a bare one", () => {
    register("a", [{ ...page("blog", 10), icon: "icon:pencil" }]);
    expect(nextpressRegistries.adminMenu.menuFor()[0].icon).toBe(PREDEFINED_ICONS.pencil);
  });

  test("svg: code reaches the client as written", () => {
    const code = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>';
    register("a", [{ ...page("blog", 10), icon: `svg:${code}` }]);
    expect(nextpressRegistries.adminMenu.menuFor()[0].icon).toBe(code);
  });

  test("an unknown icon is reported and dropped, not the entry", () => {
    const logged = warnings(() =>
      register("a", [{ ...page("blog", 10), icon: "rocket" }])
    );

    const [item] = nextpressRegistries.adminMenu.menuFor();
    expect(item.label).toBe("blog");
    expect(item.icon).toBeUndefined();
    expect(logged.join(" ")).toContain('unknown icon "rocket"');
  });

  test("svg: code that is not one svg element is dropped", () => {
    const logged = warnings(() =>
      register("a", [{ ...page("blog", 10), icon: "svg:<div></div>" }])
    );

    expect(nextpressRegistries.adminMenu.menuFor()[0].icon).toBeUndefined();
    expect(logged.join(" ")).toContain("one <svg> element");
  });

  test("the manifest projection carries the icon", () => {
    const { pages } = projectAdminMenuDeclarations(
      "blog",
      [{ path: "list", menuLabel: "Blog", icon: "pencil" }],
      []
    );
    expect(pages[0].icon).toBe("pencil");
  });
});

describe("manifest projection", () => {
  test("adminMenuKey defaults to the addon name", () => {
    const { pages } = projectAdminMenuDeclarations(
      "blog",
      [{ path: "list", menuLabel: "Blog" }],
      []
    );
    expect(pages[0].key).toBe("blog");
    expect(pages[0].href).toBe("/cpanel/adminpage/blog/list");
  });

  test("a parameterised path cannot be a menu link", () => {
    const { pages, failures } = projectAdminMenuDeclarations(
      "blog",
      [{ path: "edit/[id]", menuLabel: "Edit" }],
      []
    );
    expect(pages).toEqual([]);
    expect(failures[0].reason).toContain("parameterised path");
  });
});
