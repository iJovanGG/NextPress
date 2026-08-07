import { beforeEach, expect, test } from "vitest";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registeredSpecialType } from "NextPress/special-pages/specialPageProtection";
import { testAddon } from "../helpers/testAddon";

beforeEach(() => {
  nextpressRegistries.specialPages.unregisterAddon("plugin:shop");
  nextpressRegistries.specialPages.register(
    testAddon("shop", { specialPages: [{ name: "cart", label: "Cart" }] })
  );
});

test("a special type that an addon registers is returned", () => {
  expect(registeredSpecialType({ specialType: "cart" })).toBe("cart");
});

test("a special type that no addon registers is not returned", () => {
  nextpressRegistries.specialPages.unregisterAddon("plugin:shop");

  expect(registeredSpecialType({ specialType: "cart" })).toBeUndefined();
});

test("a page without a special type has none", () => {
  expect(registeredSpecialType({})).toBeUndefined();
});
