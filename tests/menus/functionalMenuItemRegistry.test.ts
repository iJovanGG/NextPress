import { afterEach, expect, test } from "vitest";
import type { FunctionalMenuItemDeclaration } from "NextPress/menus/functionalMenuItemRegistry";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const run = () => null;
const registry = () => nextpressRegistries.functionalMenuItems;

const withItems = (name: string, functionalMenuItems: FunctionalMenuItemDeclaration[]) =>
  testAddon(name, { functionalMenuItems });

afterEach(() => {
  registry().unregisterAddon("plugin:a");
  registry().unregisterAddon("plugin:b");
});

test("a name another owner holds is refused", () => {
  registry().register(withItems("a", [{ name: "shared", label: "Shared", function: run }]));

  expect(
    registry().findConflicts(
      withItems("b", [{ name: "shared", label: "S", function: "file:x.js;function:y" }])
    )
  ).toEqual(['functional menu item "shared" is already registered']);
});

test("unregistering an owner removes only its items", () => {
  registry().register(withItems("a", [{ name: "one", label: "One", function: run }]));
  registry().register(withItems("b", [{ name: "two", label: "Two", function: run }]));

  registry().unregisterAddon("plugin:a");

  expect(registry().get("one")).toBeUndefined();
  expect(registry().get("two")?.owner).toBe("plugin:b");
});

test("a declaration needs a name, a label and a file function", () => {
  expect(
    registry().findConflicts(
      withItems("a", [{ name: "ok", label: "Ok", function: "file:menu.js;function:ok" }])
    )
  ).toEqual([]);
  expect(
    registry().findConflicts(withItems("a", [{ name: "bad", label: "", function: "nope" }]))
  ).toHaveLength(2);
});
