import { beforeEach, expect, test } from "vitest";
import { elementPermissionEntries } from "NextPress/authorization/elementPermissionEntries";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../helpers/testAddon";

beforeEach(() => {
  nextpressRegistries.roles.setElementPermissions([]);
  for (const name of ["entries", "aaa"]) {
    nextpressRegistries.elements.unregisterAddon(`plugin:${name}`);
    nextpressRegistries.elements.register(
      testAddon(name, {
        pageElements: [
          { name: "zeta", label: "Zeta", requiredRoles: ["admin"] },
          { name: "alpha", label: "Alpha" },
        ],
      })
    );
  }
});

function ours(role: string, stored: Parameters<typeof elementPermissionEntries>[1]) {
  return elementPermissionEntries(role, stored).filter((entry) => entry.id.startsWith("entries:"));
}

test("with no stored override the state is the element default", () => {
  expect(ours("editor", []).map((entry) => [entry.id, entry.allowed])).toEqual([
    ["entries:alpha", true],
    ["entries:zeta", false],
  ]);
});

test("the passed overrides decide, not the registry cache", () => {
  nextpressRegistries.roles.setElementPermissions([
    { elementId: "entries:alpha", allowedRoles: [], blockedRoles: ["editor"] },
  ]);
  const stored = [{ elementId: "entries:zeta", allowedRoles: ["editor"], blockedRoles: [] }];

  expect(ours("editor", stored).map((entry) => [entry.id, entry.allowed])).toEqual([
    ["entries:alpha", true],
    ["entries:zeta", true],
  ]);
});

test("entries are ordered by addon group, then label", () => {
  const ids = elementPermissionEntries("editor", []).map((entry) => entry.id);

  expect(ids.indexOf("aaa:alpha")).toBeLessThan(ids.indexOf("aaa:zeta"));
  expect(ids.indexOf("aaa:zeta")).toBeLessThan(ids.indexOf("entries:alpha"));
});

test("the core group comes first, as in the builder's elements panel", () => {
  nextpressRegistries.elements.unregisterAddon("plugin:core");
  nextpressRegistries.elements.register(testAddon("core", { pageElements: [{ name: "text" }] }));
  const ids = elementPermissionEntries("editor", []).map((entry) => entry.id.split(":")[0]);

  expect(ids.indexOf("core")).toBeLessThan(ids.indexOf("aaa"));
});
