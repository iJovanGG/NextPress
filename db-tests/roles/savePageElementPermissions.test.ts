import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, truncateAll } from "../client";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../../tests/helpers/testAddon";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const session = vi.hoisted(() => ({ allowed: true, role: "admin" }));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageRolePageElementPermissions: async () => session.allowed,
}));
vi.mock("NextPress/authorization/roles", () => ({
  getCurrentUserRole: async () => session.role,
}));

const { savePageElementPermissions } = await import(
  "../../app/cpanel/(panel)/users/roles/pageelementpermissions/actions"
);

const GATED = "perm:gated";
const OPEN = "perm:open";

async function rows() {
  return rawTestSql`
    select element_id, allowed_roles, blocked_roles
    from page_element_role_permissions order by element_id
  `;
}

beforeEach(async () => {
  await truncateAll();
  session.allowed = true;
  session.role = "admin";
  nextpressRegistries.roles.setElementPermissions([]);
  for (const owner of ["plugin:perm"]) {
    nextpressRegistries.roles.unregisterAddon(owner);
    nextpressRegistries.elements.unregisterAddon(owner);
  }
  const addon = testAddon("perm", {
    roles: [
      { name: "perm:editor", capabilities: [] },
      { name: "perm:author", capabilities: [] },
    ],
    pageElements: [{ name: "gated", requiredRoles: ["admin"] }, { name: "open" }],
  });
  nextpressRegistries.roles.register(addon);
  nextpressRegistries.elements.register(addon);
});

afterAll(closeTestDb);

test("a toggle that differs from the default writes the role into the matching array", async () => {
  const result = await savePageElementPermissions("perm:editor", [GATED]);

  expect(result).toEqual({ ok: true });
  expect(await rows()).toEqual([
    { element_id: GATED, allowed_roles: ["perm:editor"], blocked_roles: [] },
    { element_id: OPEN, allowed_roles: [], blocked_roles: ["perm:editor"] },
  ]);
});

test("the registry applies the saved rows at once", async () => {
  await savePageElementPermissions("perm:editor", [GATED]);

  const roles = nextpressRegistries.roles;
  expect(roles.canPlaceElement("perm:editor", GATED, ["admin"])).toBe(true);
  expect(roles.canPlaceElement("perm:editor", OPEN, undefined)).toBe(false);
});

test("a toggle equal to the default writes nothing", async () => {
  const result = await savePageElementPermissions("perm:editor", [OPEN]);

  expect(result).toEqual({ ok: true });
  expect(await rows()).toEqual([]);
});

test("another role's entries stay when this role is saved", async () => {
  await savePageElementPermissions("perm:editor", [GATED]);
  await savePageElementPermissions("perm:author", [GATED, OPEN]);

  expect(await rows()).toEqual([
    { element_id: GATED, allowed_roles: ["perm:editor", "perm:author"], blocked_roles: [] },
    { element_id: OPEN, allowed_roles: [], blocked_roles: ["perm:editor"] },
  ]);
});

test("a toggle back to the default deletes the row it empties", async () => {
  await savePageElementPermissions("perm:editor", [GATED]);
  await savePageElementPermissions("perm:editor", [OPEN]);

  expect(await rows()).toEqual([]);
});

test("a role is moved between the arrays, never in both", async () => {
  await savePageElementPermissions("perm:editor", [GATED]);
  await savePageElementPermissions("perm:editor", [OPEN]);
  await savePageElementPermissions("perm:editor", []);

  expect(await rows()).toEqual([
    { element_id: OPEN, allowed_roles: [], blocked_roles: ["perm:editor"] },
  ]);
});

test("rows of an element nothing registers stay", async () => {
  await rawTestSql`
    insert into page_element_role_permissions (element_id, allowed_roles)
    values ('plugin:gone:thing', ${["perm:editor"]})
  `;

  await savePageElementPermissions("perm:editor", []);

  expect((await rows()).map((row) => row.element_id)).toContain("plugin:gone:thing");
});

test("an id that is not a registered element is ignored", async () => {
  await savePageElementPermissions("perm:editor", ["perm:ghost"]);

  expect((await rows()).map((row) => row.element_id)).not.toContain("perm:ghost");
});

test("a missing capability is refused and writes nothing", async () => {
  session.allowed = false;

  const result = await savePageElementPermissions("perm:editor", [GATED]);

  expect(result).toHaveProperty("error");
  expect(await rows()).toEqual([]);
});

test("the admin role is refused", async () => {
  const result = await savePageElementPermissions("admin", []);

  expect(result).toHaveProperty("error");
  expect(await rows()).toEqual([]);
});

test("the user's own role is refused", async () => {
  session.role = "perm:editor";

  const result = await savePageElementPermissions("perm:editor", [GATED]);

  expect(result).toHaveProperty("error");
  expect(await rows()).toEqual([]);
});

test("an inactive role is refused", async () => {
  const result = await savePageElementPermissions("perm:ghost", [GATED]);

  expect(result).toHaveProperty("error");
  expect(await rows()).toEqual([]);
});
