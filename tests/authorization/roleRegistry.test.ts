import { afterEach, describe, expect, test, beforeEach } from "vitest";
import { generateUserContext } from "NextPress/authorization/userContext";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

function role(name: string, capabilities: string[], label?: string) {
  return { name, label, capabilities };
}

// The registry is pinned on globalThis, so it carries between test files.
beforeEach(() => {
  for (const owner of OWNERS) nextpressRegistries.roles.unregisterAddon(owner);
});

const OWNERS = ["plugin:core", "plugin:blog", "plugin:shop"];

describe("roles.register", () => {
  test("a second addon adds to a role it does not own", () => {
    nextpressRegistries.roles.register(testAddon("core", { roles: [role("admin", ["manage_options"], "Administrator")] }));
    nextpressRegistries.roles.register(testAddon("blog", { roles: [role("admin", ["edit_pages"])] }));

    expect([...nextpressRegistries.roles.capsFor("admin")!].sort()).toEqual([
      "edit_pages",
      "manage_options",
    ]);
  });

  test("the first label wins, but a missing one is filled in later", () => {
    nextpressRegistries.roles.register(testAddon("core", { roles: [role("editor", [])] }));
    nextpressRegistries.roles.register(testAddon("blog", { roles: [role("editor", [], "Editor")] }));

    expect(nextpressRegistries.roles.list()).toContainEqual({ name: "editor", label: "Editor" });
  });
});

describe("roles.unregisterAddon", () => {
  test("removes only roles the addon owns", () => {
    nextpressRegistries.roles.register(testAddon("core", { roles: [role("admin", ["manage_options"])] }));
    nextpressRegistries.roles.register(testAddon("blog", { roles: [role("blog:author", ["edit_pages"])] }));

    nextpressRegistries.roles.unregisterAddon("plugin:blog");

    expect(nextpressRegistries.roles.capsFor("blog:author")).toBeUndefined();
    expect(nextpressRegistries.roles.capsFor("admin")).toBeDefined();
  });

  // The accepted cost of a flat set: no per-capability provenance to unwind.
  test("leaves capabilities it added to another owner's role", () => {
    nextpressRegistries.roles.register(testAddon("core", { roles: [role("admin", ["manage_options"])] }));
    nextpressRegistries.roles.register(testAddon("blog", { roles: [role("admin", ["edit_pages"])] }));

    nextpressRegistries.roles.unregisterAddon("plugin:blog");

    expect(nextpressRegistries.roles.capsFor("admin")!.has("edit_pages")).toBe(true);
  });

  // Handing out the live set would let one caller edit what every later request
  // reads.
  test("returns a copy, not the registry's own set", () => {
    nextpressRegistries.roles.register(testAddon("core", { roles: [role("admin", ["manage_options"])] }));

    nextpressRegistries.roles.capsFor("admin")!.add("forged");

    expect(nextpressRegistries.roles.capsFor("admin")!.has("forged")).toBe(false);
  });
});

describe("roleCan", () => {
  beforeEach(() => {
    nextpressRegistries.roles.register(testAddon("core", { roles: [role("admin", ["manage_options"])] }));
  });

  test("answers a held and an unheld capability", () => {
    expect(nextpressRegistries.roles.can("admin", "manage_options")).toBe(true);
    expect(nextpressRegistries.roles.can("admin", "edit_pages")).toBe(false);
  });

  // A user whose role was unregistered with its addon must be refused, not
  // crash the request.
  test("an unknown role holds nothing", () => {
    expect(nextpressRegistries.roles.can("ghost", "manage_options")).toBe(false);
  });

  // roleCan reads the registry's own set where capsForRole copies it; the two
  // must not be able to disagree.
  test("agrees with capsForRole", () => {
    nextpressRegistries.roles.register(testAddon("blog", { roles: [role("blog:author", ["edit_pages", "publish_pages"])] }));

    for (const roleName of ["admin", "blog:author", "ghost"]) {
      for (const cap of ["manage_options", "edit_pages", "publish_pages", "nope"]) {
        expect(nextpressRegistries.roles.can(roleName, cap)).toBe(
          nextpressRegistries.roles.capsFor(roleName)?.has(cap) ?? false
        );
      }
    }
  });
});

describe("isActiveRole", () => {
  test("admin passes even with an empty registry", () => {
    expect(nextpressRegistries.roles.isActive("admin")).toBe(true);
  });

  test("a registered role passes and an unknown one does not", () => {
    nextpressRegistries.roles.register(testAddon("blog", { roles: [role("blog:author", [])] }));

    expect(nextpressRegistries.roles.isActive("blog:author")).toBe(true);
    expect(nextpressRegistries.roles.isActive("blog:ghost")).toBe(false);
    expect(nextpressRegistries.roles.isActive(undefined)).toBe(false);
  });
});

describe("generateUserContext", () => {
  test("reads the role's capabilities", () => {
    nextpressRegistries.roles.register(testAddon("blog", { roles: [role("blog:author", ["edit_pages"])] }));

    expect(generateUserContext("u1", "blog:author")).toEqual({
      userId: "u1",
      role: "blog:author",
      caps: new Set(["edit_pages"]),
    });
  });

  test("an unknown role holds nothing rather than throwing", () => {
    expect(generateUserContext("u1", "gone").caps).toEqual(new Set());
  });

  // The registry hands out a live Set; a context that shared it would let one
  // request edit every later request's capabilities.
  test("the capabilities are a copy, not the registry's own set", () => {
    nextpressRegistries.roles.register(testAddon("blog", { roles: [role("blog:author", ["edit_pages"])] }));

    generateUserContext("u1", "blog:author").caps.add("forged");

    expect(nextpressRegistries.roles.capsFor("blog:author")?.has("forged")).toBe(false);
  });
});

describe("roles.canPlaceElement", () => {
  const roles = () => nextpressRegistries.roles;

  test("an element with no requiredRoles is allowed for every role", () => {
    expect(roles().canPlaceElement("editor", "core:text", undefined)).toBe(true);
  });

  test("a listed role is allowed", () => {
    expect(roles().canPlaceElement("editor", "core:html", ["editor"])).toBe(true);
  });

  test("an unlisted role is blocked", () => {
    expect(roles().canPlaceElement("author", "core:html", ["editor"])).toBe(false);
  });

  test("an empty list allows only the admin", () => {
    expect(roles().canPlaceElement("editor", "core:html", [])).toBe(false);
    expect(roles().canPlaceElement("admin", "core:html", [])).toBe(true);
  });

  test("the admin is allowed whatever the list holds", () => {
    expect(roles().canPlaceElement("admin", "core:html", ["editor"])).toBe(true);
  });
});

describe("roles.canPlaceElement overrides", () => {
  const roles = () => nextpressRegistries.roles;
  const override = (elementId: string, allowedRoles: string[], blockedRoles: string[]) => ({
    elementId,
    allowedRoles,
    blockedRoles,
  });

  afterEach(() => roles().setElementPermissions([]));

  test("allowed_roles allows a role the default blocks", () => {
    roles().setElementPermissions([override("core:html", ["editor"], [])]);

    expect(roles().canPlaceElement("editor", "core:html", ["admin"])).toBe(true);
    expect(roles().canPlaceElement("author", "core:html", ["admin"])).toBe(false);
  });

  test("blocked_roles blocks a role the default allows", () => {
    roles().setElementPermissions([override("core:text", [], ["editor"])]);

    expect(roles().canPlaceElement("editor", "core:text", undefined)).toBe(false);
    expect(roles().canPlaceElement("author", "core:text", undefined)).toBe(true);
  });

  test("the admin is allowed whatever blocked_roles holds", () => {
    roles().setElementPermissions([override("core:text", [], ["admin"])]);

    expect(roles().canPlaceElement("admin", "core:text", undefined)).toBe(true);
  });

  test("a load replaces the overrides it held", () => {
    roles().setElementPermissions([override("core:text", [], ["editor"])]);
    roles().setElementPermissions([]);

    expect(roles().canPlaceElement("editor", "core:text", undefined)).toBe(true);
  });
});
