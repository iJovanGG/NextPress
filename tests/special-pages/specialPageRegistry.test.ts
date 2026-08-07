import { afterEach, beforeEach, expect, test } from "vitest";
import { CORE_KEY, type ActivatedAddon } from "NextPress/addons/types";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const registry = () => nextpressRegistries.specialPages;

const core = (): ActivatedAddon => ({
  key: CORE_KEY,
  name: CORE_KEY,
  type: "core",
  dir: process.cwd(),
  manifest: {
    name: CORE_KEY,
    specialPages: [
      { name: "home", label: "Home", staticRoute: "/" },
      { name: "login", label: "Login", staticRoute: "/login" },
    ],
  },
});

function reset() {
  for (const owner of [CORE_KEY, "plugin:shop", "plugin:wiki"]) registry().unregisterAddon(owner);
}

beforeEach(() => {
  reset();
  registry().register(core());
});
afterEach(reset);

test("a free name is accepted and found by its name", () => {
  const shop = testAddon("shop", { specialPages: [{ name: "cart", label: "Cart" }] });

  expect(registry().findConflicts(shop)).toEqual([]);
  registry().register(shop);
  expect(registry().get("cart")).toMatchObject({ name: "cart", label: "Cart" });
  expect(registry().declared().map((decl) => decl.name)).toEqual(["home", "login", "cart"]);
});

test("a name another addon registered is refused", () => {
  registry().register(testAddon("shop", { specialPages: [{ name: "cart", label: "Cart" }] }));
  const wiki = testAddon("wiki", { specialPages: [{ name: "cart", label: "Basket" }] });

  expect(registry().findConflicts(wiki)).toEqual(['special page "cart" is already registered by "plugin:shop"']);
});

test.each(["home", "login"])("an addon cannot take %s from core", (name) => {
  const shop = testAddon("shop", { specialPages: [{ name, label: "Mine" }] });

  expect(registry().findConflicts(shop)).toEqual([`special page "${name}" is already registered by "core"`]);
});

test("an addon declaration with a staticRoute is refused", () => {
  const shop = testAddon("shop", { specialPages: [{ name: "cart", label: "Cart", staticRoute: "/cart" }] });

  expect(registry().findConflicts(shop)).toEqual(['special page "cart": only core may set staticRoute']);
});

test("an addon declaring the same name twice is refused", () => {
  const shop = testAddon("shop", {
    specialPages: [
      { name: "cart", label: "Cart" },
      { name: "cart", label: "Cart 2" },
    ],
  });

  expect(registry().findConflicts(shop)).toEqual(['duplicate special page: "cart"']);
});

test("the noindex types are the declarations with noIndex set", () => {
  registry().register(
    testAddon("shop", {
      specialPages: [
        { name: "cart", label: "Cart", noIndex: true },
        { name: "shop", label: "Shop" },
      ],
    })
  );

  expect(registry().isNoIndex("cart")).toBe(true);
  expect(registry().isNoIndex("shop")).toBe(false);
  expect(registry().isNoIndex("missing")).toBe(false);
  expect(registry().noIndexNames()).toEqual(["cart"]);
});

test("the static route slugs drop the leading slash", () => {
  expect(registry().staticRouteSlugs()).toEqual(["", "login"]);
});

test("an unregistered addon frees its names", () => {
  registry().register(testAddon("shop", { specialPages: [{ name: "cart", label: "Cart" }] }));
  registry().unregisterAddon("plugin:shop");

  expect(registry().get("cart")).toBeUndefined();
});
