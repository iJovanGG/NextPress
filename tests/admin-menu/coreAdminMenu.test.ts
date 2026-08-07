import { afterEach, describe, expect, test } from "vitest";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_ADMIN_MENU_LINKS } from "NextPress/admin-menu/coreAdminMenu";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

function registerCoreAdminMenu() {
  const { pages, subPages } = CORE_ADMIN_MENU_LINKS;
  nextpressRegistries.adminMenu.addPages(CORE_KEY, pages, subPages);
}

// Built here rather than imported from authorization/capabilities, whose module
// reaches the database client through currentUser. Same rule as capabilityCheck:
// an entry declaring no capability is permitted.
const holding = (...caps: string[]) => {
  const held = new Set(caps);
  return (capability?: string) => !capability || held.has(capability);
};

// The registry lives on globalThis, so core's own entries are dropped after.
afterEach(() => nextpressRegistries.adminMenu.removeOwner(CORE_KEY));

describe("core admin menu", () => {
  // menuFor permits an entry that declares no capability, so an
  // undeclared core screen renders for every signed-in role -- which is how
  // Media, Templates, Plugins and Options were reachable by anyone.
  test("every core entry declares a capability", () => {
    registerCoreAdminMenu();

    const undeclared = nextpressRegistries.adminMenu.nodes()
      .filter((node) => !node.capability)
      .map((node) => node.label);

    expect(undeclared).toEqual([]);
  });

  test("a role holding nothing is offered no core entry", () => {
    registerCoreAdminMenu();

    expect(nextpressRegistries.adminMenu.menuFor(holding())).toEqual([]);
  });

  test("a capability reveals only the entry that declares it", () => {
    registerCoreAdminMenu();

    const labels = nextpressRegistries.adminMenu.menuFor(holding("manage_plugins")).map(
      (item) => item.label
    );

    expect(labels).toEqual(["Plugins"]);
  });

  test("manage_options reveals Themes with Options, and the Themes sub pages", () => {
    registerCoreAdminMenu();

    const menu = nextpressRegistries.adminMenu.menuFor(holding("manage_options"));
    const themes = menu.find((item) => item.label === "Themes");

    expect(menu.map((item) => item.label)).toEqual(["Themes", "Options"]);
    expect(themes?.children.map((item) => item.label)).toEqual(["All themes", "Variables"]);
  });

  test("manage_menus alone reveals Menus", () => {
    registerCoreAdminMenu();

    const labels = nextpressRegistries.adminMenu.menuFor(holding("manage_menus")).map(
      (item) => item.label
    );

    expect(labels).toEqual(["Menus"]);
  });

  test("manage_mail_templates alone reveals Mail templates", () => {
    registerCoreAdminMenu();

    const labels = nextpressRegistries.adminMenu.menuFor(holding("manage_mail_templates")).map(
      (item) => item.label
    );

    expect(labels).toEqual(["Mail templates"]);
  });

  test("manage_forms alone reveals Forms", () => {
    registerCoreAdminMenu();

    const labels = nextpressRegistries.adminMenu.menuFor(holding("manage_forms")).map(
      (item) => item.label
    );

    expect(labels).toEqual(["Forms"]);
  });

  test("cpanelAccess alone reveals View site, then Dashboard", () => {
    registerCoreAdminMenu();

    const labels = nextpressRegistries.adminMenu.menuFor(holding("cpanelAccess")).map(
      (item) => item.label
    );

    expect(labels).toEqual(["View site", "Dashboard"]);
  });

  test("View site and Dashboard lead the menu, ahead of a page type", () => {
    registerCoreAdminMenu();
    nextpressRegistries.adminMenu.addPages(
      "plugin:test",
      [{ key: "posts", icon: "page", label: "Posts", href: "/cpanel/pages/post", order: 10, capability: "cpanelAccess" }],
      []
    );

    const labels = nextpressRegistries.adminMenu.menuFor(holding("cpanelAccess")).map(
      (item) => item.label
    );
    nextpressRegistries.adminMenu.removeOwner("plugin:test");

    expect(labels).toEqual(["View site", "Dashboard", "Posts"]);
  });

  test("media_upload alone reveals Media", () => {
    registerCoreAdminMenu();

    const labels = nextpressRegistries.adminMenu.menuFor(holding("media_upload")).map(
      (item) => item.label
    );

    expect(labels).toEqual(["Media"]);
  });
});

describe("core admin menu: Users", () => {
  test("Users offers All Users, then Roles, each under its own capability", () => {
    registerCoreAdminMenu();

    const users = nextpressRegistries.adminMenu
      .menuFor(holding("list_users", "manage_role_page_element_permissions"))
      .find((item) => item.label === "Users");

    expect(users?.children.map((child) => [child.label, child.href])).toEqual([
      ["All Users", "/cpanel/users"],
      ["Roles", "/cpanel/users/roles/pageelementpermissions"],
    ]);
  });

  test("list_users alone hides Roles", () => {
    registerCoreAdminMenu();

    const users = nextpressRegistries.adminMenu
      .menuFor(holding("list_users"))
      .find((item) => item.label === "Users");

    expect(users?.children.map((child) => child.label)).toEqual(["All Users"]);
  });
});
