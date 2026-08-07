import { describe, expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { buildMenuTree } from "NextPress/menus/buildMenuTree";
import Menu from "NextPress/menus/Menu";
import { menuNameError, parseStoredMenuNames } from "NextPress/menus/menuNames";
import { parseMenuTree } from "NextPress/menus/parseMenuTree";
import type { StoredMenuItem } from "NextPress/db/queries/menus";
import { registerCorePageTypes } from "../helpers/testAddon";

// Makes "pageType:page" active, so a route item's link is live.
registerCorePageTypes();

function storedItem(fields: Partial<StoredMenuItem> & { id: number }): StoredMenuItem {
  return {
    parentId: null,
    position: 0,
    label: `Item ${fields.id}`,
    menuItemType: "route",
    routeId: fields.id,
    urlPath: `item-${fields.id}`,
    targetType: "pageType:page",
    fallbackUrlPath: null,
    fallbackTargetType: null,
    functionalMenuItemName: null,
    customUrl: null,
    openInNewTab: false,
    ...fields,
  };
}

describe("buildMenuTree", () => {
  test("nests children and orders siblings by position", () => {
    const { menuItems: tree } = buildMenuTree([
      storedItem({ id: 1, position: 1 }),
      storedItem({ id: 2, position: 0 }),
      storedItem({ id: 3, parentId: 1, position: 0 }),
    ]);

    expect(tree.map((item) => item.label)).toEqual(["Item 2", "Item 1"]);
    expect(tree[1].children.map((item) => item.link)).toEqual(["/item-3"]);
  });

  test("an item without a route has a null link", () => {
    const [item] = buildMenuTree([
      storedItem({ id: 1, routeId: null, urlPath: null, targetType: null }),
    ]).menuItems;

    expect(item.link).toBeNull();
  });

  test("an inactive route links to its active fallback", () => {
    const [item] = buildMenuTree([
      storedItem({
        id: 1,
        urlPath: "category/news/hello",
        targetType: "pageTax:gone:category",
        fallbackUrlPath: "page/hello",
        fallbackTargetType: "pageType:page",
      }),
    ]).menuItems;

    expect(item.link).toBe("/page/hello");
  });

  test("an inactive route whose fallback is inactive too is a dead link", () => {
    const [item] = buildMenuTree([
      storedItem({
        id: 1,
        targetType: "pageTax:gone:category",
        fallbackUrlPath: "gone/hello",
        fallbackTargetType: "fallbackPageTax:gone:category",
      }),
    ]).menuItems;

    expect(item.link).toBeNull();
  });

  test("a custom URL item keeps its url, flag and children", () => {
    const { menuItems } = buildMenuTree([
      storedItem({ id: 1, menuItemType: "customUrl", routeId: null, urlPath: null, customUrl: "#", openInNewTab: true }),
      storedItem({ id: 2, parentId: 1 }),
    ]);

    expect(menuItems).toEqual([
      {
        label: "Item 1",
        link: "#",
        newTab: true,
        children: [{ label: "Item 2", link: "/item-2", newTab: false, children: [] }],
      },
    ]);
  });

  test("a functional item is listed in funcMenuItems and loses stored children", () => {
    const { menuItems, funcMenuItems } = buildMenuTree([
      storedItem({ id: 1, menuItemType: "functional", routeId: null, functionalMenuItemName: "core.login" }),
      storedItem({ id: 2, parentId: 1 }),
    ]);

    expect(menuItems).toEqual([
      { label: "Item 1", link: null, newTab: false, children: [], functionName: "core.login" },
    ]);
    expect(funcMenuItems[0]).toBe(menuItems[0]);
  });
});

describe("Menu", () => {
  test("renders a dead link as text and a live one as a link", () => {
    const html = renderToStaticMarkup(
      <Menu
        items={[
          { label: "Gone", link: null, newTab: false, children: [] },
          { label: "About", link: "/about", newTab: false, children: [] },
        ]}
      />
    );

    expect(html).toContain("<span>Gone</span>");
    expect(html).toContain('href="/about"');
  });

  test("opens only a newTab item in a new tab", () => {
    const html = renderToStaticMarkup(
      <Menu
        items={[
          { label: "Docs", link: "https://example.com", newTab: true, children: [] },
          { label: "About", link: "/about", newTab: false, children: [] },
        ]}
      />
    );

    expect(html).toContain(
      'href="https://example.com" class="hover:underline" target="_blank" rel="noopener noreferrer"'
    );
    expect(html).toContain('<a href="/about" class="hover:underline">');
  });

  test("renders nothing for an empty menu", () => {
    expect(renderToStaticMarkup(<Menu items={[]} />)).toBe("");
  });
});

describe("menu names", () => {
  test("a duplicate is refused whatever its case", () => {
    expect(menuNameError("FOOTER", ["primary", "footer"])).toBeDefined();
    expect(menuNameError("header", ["primary", "footer"])).toBeUndefined();
  });

  test("an empty name is refused", () => {
    expect(menuNameError("", ["primary"])).toBeDefined();
  });

  test("a stored value that is not a list of strings reads as none", () => {
    expect(parseStoredMenuNames("a")).toEqual([]);
    expect(parseStoredMenuNames({ a: 1 })).toEqual([]);
    expect(parseStoredMenuNames(undefined)).toEqual([]);
    expect(parseStoredMenuNames(["a", 2])).toEqual(["a"]);
  });
});

describe("parseMenuTree", () => {
  const none = new Set<string>();

  test("trims labels and keeps the nesting", () => {
    expect(
      parseMenuTree(
        [{ label: " A ", routeId: 1, functionName: null, customUrl: null, openInNewTab: false, children: [{ label: "B", routeId: null, functionName: null, customUrl: null, openInNewTab: false, children: [] }] }],
        none
      )
    ).toEqual({
      tree: [{ label: "A", routeId: 1, functionName: null, customUrl: null, openInNewTab: false, children: [{ label: "B", routeId: null, functionName: null, customUrl: null, openInNewTab: false, children: [] }] }],
    });
  });

  test("refuses an empty label at any depth", () => {
    expect(
      parseMenuTree(
        [{ label: "A", routeId: 1, functionName: null, customUrl: null, openInNewTab: false, children: [{ label: " ", routeId: 2, functionName: null, customUrl: null, openInNewTab: false, children: [] }] }],
        none
      )
    ).toEqual({ error: "Every menu item needs a label." });
  });

  test("refuses a malformed tree", () => {
    expect(parseMenuTree("x", none)).toHaveProperty("error");
    expect(
      parseMenuTree([{ label: "A", routeId: "1", functionName: null, customUrl: null, openInNewTab: false, children: [] }], none)
    ).toHaveProperty("error");
  });

  test("accepts a known functional item and refuses an unknown one", () => {
    const item = { label: "Log in", routeId: null, functionName: "core.login", customUrl: null, openInNewTab: false, children: [] };

    expect(parseMenuTree([item], new Set(["core.login"]))).toEqual({ tree: [item] });
    expect(parseMenuTree([item], none)).toHaveProperty("error");
  });

  test("refuses children under a functional item", () => {
    const child = { label: "B", routeId: 1, functionName: null, customUrl: null, openInNewTab: false, children: [] };

    expect(
      parseMenuTree(
        [{ label: "A", routeId: null, functionName: "core.login", customUrl: null, openInNewTab: false, children: [child] }],
        new Set(["core.login"])
      )
    ).toEqual({ error: "A functional menu item cannot have children." });
  });

  describe("custom URL items", () => {
    function custom(customUrl: string, extra: Record<string, unknown> = {}) {
      return { label: "Docs", routeId: null, functionName: null, customUrl, openInNewTab: true, children: [], ...extra };
    }

    test("trims the url and keeps the new-tab flag", () => {
      expect(parseMenuTree([custom(" https://example.com ")], none)).toEqual({
        tree: [custom("https://example.com")],
      });
    });

    test("refuses a url outside the allow-list", () => {
      expect(parseMenuTree([custom("javascript:alert(1)")], none)).toHaveProperty("error");
    });

    test("refuses a url together with a route or a function", () => {
      expect(parseMenuTree([custom("/a", { routeId: 1 })], none)).toEqual({
        error: "The menu is malformed.",
      });
      expect(parseMenuTree([custom("/a", { functionName: "core.login" })], new Set(["core.login"]))).toEqual({
        error: "The menu is malformed.",
      });
    });

    test("forces the new-tab flag off on a route item", () => {
      const parsed = parseMenuTree(
        [{ label: "A", routeId: 1, functionName: null, customUrl: null, openInNewTab: true, children: [] }],
        none
      );

      expect(parsed).toEqual({
        tree: [{ label: "A", routeId: 1, functionName: null, customUrl: null, openInNewTab: false, children: [] }],
      });
    });
  });
});
