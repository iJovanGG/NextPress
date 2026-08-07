import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { testAddon } from "../helpers/testAddon";
import { ids, node } from "../helpers/templateNodes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { addonKey } from "NextPress/addons/types";
import { hasRegisteredDefault, specialPageDefault } from "NextPress/special-pages/specialPageDefault";

let dir: string;

function file(name: string, tree: unknown): string {
  const target = path.join(dir, name);
  writeFileSync(target, JSON.stringify(tree));
  return target;
}

function registerTheme(name: string, specialPageDefaults: { specialPage: string; content: string; styles?: string }[]) {
  nextpressRegistries.theme.register(testAddon(name, { specialPageDefaults }, { type: "theme", dir }));
}

function registerShop(withDefault: boolean) {
  const defaultContent = withDefault ? { content: file("shop.json", [node("shop:own")]) } : undefined;
  nextpressRegistries.specialPages.register(
    testAddon("shop", { specialPages: [{ name: "cart", label: "Cart", defaultContent }] })
  );
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-theme-special-"));
});

afterEach(() => {
  nextpressRegistries.theme.unregisterAddon(addonKey("theme", "nine"));
  nextpressRegistries.theme.unregisterAddon(addonKey("theme", "ten"));
  nextpressRegistries.specialPages.unregisterAddon(addonKey("plugin", "shop"));
  rmSync(dir, { recursive: true, force: true });
});

test("a theme default beats the default of the declaring addon", () => {
  registerShop(true);
  registerTheme("nine", [{ specialPage: "cart", content: file("theme.json", [node("theme")]) }]);

  const found = specialPageDefault("cart");

  expect(ids(found!.content)).toEqual(["nine:theme"]);
  expect(found!.label).toBe("Cart");
});

test("a type with no theme default falls back to the default of the declaring addon", () => {
  registerShop(true);
  registerTheme("nine", []);

  expect(ids(specialPageDefault("cart")!.content)).toEqual(["shop:own"]);
});

test("a type with neither default has none", () => {
  registerShop(false);

  expect(specialPageDefault("cart")).toBeUndefined();
});

test("a theme default for a type nothing registers applies after the type registers, with no warning", () => {
  const warn = vi.spyOn(console, "warn");
  registerTheme("nine", [{ specialPage: "cart", content: file("theme.json", [node("theme")]) }]);
  expect(specialPageDefault("cart")).toBeUndefined();

  registerShop(false);

  expect(ids(specialPageDefault("cart")!.content)).toEqual(["nine:theme"]);
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test("a theme default keeps its style map and compiles its CSS", () => {
  const key = "core:container-0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
  registerShop(false);
  registerTheme("nine", [
    {
      specialPage: "cart",
      content: file("styled.json", [{ ...node("core:container"), key }]),
      styles: file("styled.styles.json", {
        viewports: { desktop: { [key]: { padding: { value: { default: { top: 10 } } } } } },
      }),
    },
  ]);

  const found = specialPageDefault("cart")!;
  const renewedKey = found.content[0].key;

  expect(Object.keys(found.styleSettings.viewports?.desktop ?? {})).toEqual([renewedKey]);
  expect(found.css).toContain("padding-top:10px");
});

test("a theme switch changes the default at once", () => {
  registerShop(true);
  registerTheme("nine", [{ specialPage: "cart", content: file("nine.json", [node("theme")]) }]);
  nextpressRegistries.theme.unregisterAddon(addonKey("theme", "nine"));
  registerTheme("ten", [{ specialPage: "cart", content: file("ten.json", [node("theme")]) }]);

  expect(ids(specialPageDefault("cart")!.content)).toEqual(["ten:theme"]);
});

test("a duplicate special page default refuses activation", () => {
  const content = file("theme.json", [node("theme")]);
  const addon = testAddon(
    "nine",
    { specialPageDefaults: [{ specialPage: "cart", content }, { specialPage: "cart", content }] },
    { type: "theme", dir }
  );

  expect(nextpressRegistries.theme.findConflicts(addon)).toEqual([
    `special page default for "cart" is declared twice`,
  ]);
});

test("only the default of the declaring addon counts as a registered default", () => {
  registerShop(false);
  registerTheme("nine", [{ specialPage: "cart", content: file("theme.json", [node("theme")]) }]);
  expect(hasRegisteredDefault("cart")).toBe(false);

  nextpressRegistries.specialPages.unregisterAddon(addonKey("plugin", "shop"));
  registerShop(true);
  expect(hasRegisteredDefault("cart")).toBe(true);
});
