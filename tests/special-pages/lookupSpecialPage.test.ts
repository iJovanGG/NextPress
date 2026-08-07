import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CanvasNode } from "NextPress/documents/tree";
import type { PageEntry } from "NextPress/db/queries/pages";
import { resolveManifestPaths } from "NextPress/addons/resolveManifestPaths";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";
import type { SpecialPageDefault } from "NextPress/special-pages/loadSpecialPageDefault";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";

const findPublishedPageBySpecialType = vi.fn<(name: string) => Promise<PageEntry | undefined>>();
vi.mock("NextPress/db/queries/pages", () => ({ findPublishedPageBySpecialType }));
vi.mock("NextPress/db/queries/routes", () => ({ findPageRoute: async () => undefined }));

const { lookupSpecialPage } = await import("NextPress/special-pages/lookupSpecialPage");

const registry = () => nextpressRegistries.specialPages;

// Records which view the lookup chose, so a test can check the choice.
function shown(name: string) {
  return lookupSpecialPage<Record<string, unknown>>(name, {
    page: (page) => ({ page }),
    defaultContent: (defaultContent) => ({ defaultContent }),
  });
}

function node(elementId: string, settings: Record<string, unknown> = {}): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings, children: [] };
}

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-special-"));
  findPublishedPageBySpecialType.mockReset();
  findPublishedPageBySpecialType.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  registry().unregisterAddon("plugin:shop");
  registry().unregisterAddon(CORE_KEY);
  rmSync(dir, { recursive: true, force: true });
});

test("a type that no page holds shows its declared default content", async () => {
  const heading = node("core:heading", { title: "Your cart" });
  const file = path.join(dir, "cart.json");
  writeFileSync(file, JSON.stringify([heading]));
  registry().register(
    testAddon("shop", { specialPages: [{ name: "cart", label: "Cart", defaultContent: { content: file } }] })
  );

  const { defaultContent } = (await shown("cart")) as { defaultContent: SpecialPageDefault };
  const [{ key, ...rest }] = defaultContent.content;

  expect(defaultContent.label).toBe("Cart");
  expect(defaultContent.css).toBe("");
  expect(key).not.toBe(heading.key);
  expect(rest).toEqual({ elementId: "core:heading", props: {}, settings: { title: "Your cart" }, children: [] });
});

test("the default styles are compiled once, when the addon registers", async () => {
  const uuid = "0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
  const container = node("core:container");
  container.key = `core:container-${uuid}`;
  writeFileSync(path.join(dir, "cart.json"), JSON.stringify([container]));
  const styles = { viewports: { desktop: { [container.key]: { minHeight: { value: { default: { size: 100, unit: "vh" } } } } } } };
  writeFileSync(path.join(dir, "cart.styles.json"), JSON.stringify(styles));
  registry().register(
    testAddon("shop", {
      specialPages: [
        {
          name: "cart",
          label: "Cart",
          defaultContent: { content: path.join(dir, "cart.json"), styles: path.join(dir, "cart.styles.json") },
        },
      ],
    })
  );
  rmSync(path.join(dir, "cart.styles.json"));

  const first = (await shown("cart")) as { defaultContent: SpecialPageDefault };
  const second = await shown("cart");
  const key = first.defaultContent.content[0].key;

  expect(key).not.toBe(container.key);
  expect(first.defaultContent.css).toBe(`.${nodeClass(key)}{min-height:100vh}`);
  expect(second).toEqual(first);
});

test("the core defaults load from their files", async () => {
  registry().register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: path.resolve(process.cwd(), "nextpress"),
    manifest: { name: CORE_KEY, specialPages: CORE_SPECIAL_PAGES },
  });

  const login = await lookupSpecialPage("login", { page: () => undefined, defaultContent: (loaded) => loaded });
  expect(login).toMatchObject({
    label: "Login",
    content: [{ elementId: "core:container", children: [{ elementId: "core:loginform" }] }],
  });
  expect(login?.css).toContain("min-height:100vh");

  const reset = await lookupSpecialPage("reset-password", { page: () => undefined, defaultContent: (loaded) => loaded });
  expect(reset).toMatchObject({
    label: "Reset password",
    content: [{ elementId: "core:container", children: [{ elementId: "core:resetpasswordform" }] }],
  });
  expect(reset?.css).toContain("min-height:100vh");
  for (const name of ["not-found", "forbidden", "unauthorized"]) {
    const defaultContent = await lookupSpecialPage(name, {
      page: () => undefined,
      defaultContent: (loaded) => loaded,
    });
    expect(defaultContent).toMatchObject({ content: [{ elementId: "core:container" }] });
    expect(defaultContent?.css).toContain("min-height:100vh");
  }
});

test("a type with no page and no default shows nothing", async () => {
  registry().register(testAddon("shop", { specialPages: [{ name: "cart", label: "Cart" }] }));

  expect(await shown("cart")).toBeNull();
});

test("a default file that is not a node array counts as no default, with a warning", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const file = path.join(dir, "cart.json");
  writeFileSync(file, JSON.stringify({ not: "a tree" }));
  registry().register(
    testAddon("shop", { specialPages: [{ name: "cart", label: "Cart", defaultContent: { content: file } }] })
  );

  expect(await shown("cart")).toBeNull();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining(file));
});

test("a missing default file counts as no default, with a warning", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const file = path.join(dir, "missing.json");
  registry().register(
    testAddon("shop", { specialPages: [{ name: "cart", label: "Cart", defaultContent: { content: file } }] })
  );

  expect(await shown("cart")).toBeNull();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining(file));
});

test("an addon default resolves against the addon folder, bare ids qualified with the addon", async () => {
  mkdirSync(path.join(dir, "defaults"));
  writeFileSync(path.join(dir, "defaults/cart.json"), JSON.stringify([node("summary")]));
  writeFileSync(path.join(dir, "defaults/cart.styles.json"), JSON.stringify({ viewports: {} }));
  const { manifest } = resolveManifestPaths("plugin", "shop", dir, {
    name: "shop",
    specialPages: [
      {
        name: "cart",
        label: "Cart",
        defaultContent: { content: "defaults/cart.json", styles: "defaults/cart.styles.json" },
      },
    ],
  });
  registry().register(testAddon("shop", manifest, { dir }));

  expect(await shown("cart")).toMatchObject({
    defaultContent: {
      label: "Cart",
      content: [{ elementId: "shop:summary" }],
      css: "",
    },
  });
});
