import { describe, expect, test, vi, beforeEach } from "vitest";
import { CoreCapabilities } from "NextPress/authorization/capabilityKeys";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Only the session and the one database read are stood in for. The role
// registry is real, so a capability name the guards build and a name a role
// registers must actually agree.
const currentUserMock = vi.fn();
const countUsersWithRoleMock = vi.fn();

vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: () => currentUserMock(),
}));

vi.mock("NextPress/db/queries/users", () => ({
  countUsersWithRole: (role: string) => countUsersWithRoleMock(role),
}));

const guards = await import("NextPress/guards/userGuards");

const LIST = CoreCapabilities.ListUsers;
const CREATE = CoreCapabilities.CreateUsers;
const EDIT = CoreCapabilities.EditUsers;
const PROMOTE = CoreCapabilities.PromoteUsers;
const DELETE = CoreCapabilities.DeleteUsers;

// Namespaced under owner "test": the registry is pinned on globalThis and
// carries between vitest files.
function signedInAs(role: string, ...caps: string[]) {
  nextpressRegistries.roles.register(testAddon("test", { roles: [
    { name: role, label: role, capabilities: caps },
  ] }));
  currentUserMock.mockResolvedValue({ userId: "me", userRole: role });
}

// The admin rules key off the literal role name, which core owns and
// nextpressRegistries.roles.unregisterAddon("plugin:test") cannot delete -- so these assert on the decision,
// never on what the registry holds.
const asAdmin = (...caps: string[]) => signedInAs("admin", ...caps);
const asContributor = (...caps: string[]) =>
  signedInAs("test:contributor", ...caps);

// Only two things distinguish a subject here: whether it is the viewer, and
// what role it holds.
const me = { id: "me", roleName: "test:contributor" };
const them = { id: "them", roleName: "test:contributor" };
const anAdmin = { id: "an-admin", roleName: "admin" };

beforeEach(() => {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  currentUserMock.mockReset();
  countUsersWithRoleMock.mockReset().mockResolvedValue(5);
});

describe("canCurrentUserListUsers", () => {
  test("refuses without list_users", async () => {
    asContributor();
    expect(await guards.canCurrentUserListUsers()).toBeUndefined();
  });

  test("refuses when signed out", async () => {
    currentUserMock.mockResolvedValue(undefined);
    expect(await guards.canCurrentUserListUsers()).toBeUndefined();
  });

  test("reports what the screen may offer", async () => {
    asContributor(LIST, EDIT);
    expect(await guards.canCurrentUserListUsers()).toEqual({
      canCreate: false,
      canEdit: true,
      canDelete: false,
    });
  });

  // Add New leads to a screen that needs both, so one alone must not show it.
  test("canCreate needs promote_users as well as create_users", async () => {
    asContributor(LIST, CREATE);
    expect((await guards.canCurrentUserListUsers())?.canCreate).toBe(false);

    asContributor(LIST, CREATE, PROMOTE);
    expect((await guards.canCurrentUserListUsers())?.canCreate).toBe(true);
  });
});

describe("canCurrentUserCreateUser", () => {
  test("needs both capabilities", async () => {
    asContributor(CREATE);
    expect(await guards.canCurrentUserCreateUser()).toBe(false);

    asContributor(CREATE, PROMOTE);
    expect(await guards.canCurrentUserCreateUser()).toBe(true);
  });

  test("refuses when signed out", async () => {
    currentUserMock.mockResolvedValue(undefined);
    expect(await guards.canCurrentUserCreateUser()).toBe(false);
  });
});

describe("canCurrentUserEditUserProfile", () => {
  test("a missing subject is refused like a missing capability", async () => {
    asContributor(EDIT);
    expect(
      await guards.canCurrentUserEditUserProfile(undefined)
    ).toBeUndefined();
  });

  test("refuses when signed out", async () => {
    currentUserMock.mockResolvedValue(undefined);
    expect(await guards.canCurrentUserEditUserProfile(me)).toBeUndefined();
  });

  test("your own profile needs no capability", async () => {
    asContributor();
    const access = await guards.canCurrentUserEditUserProfile(me);
    expect(access?.canEditInfo).toBe(true);
    expect(access?.canEditPassword).toBe(true);
    // Your own password takes the current one.
    expect(access?.canEditPasswordNoConfirmation).toBe(false);
  });

  test("someone else's needs edit_users", async () => {
    asContributor();
    expect(await guards.canCurrentUserEditUserProfile(them)).toBeUndefined();

    asContributor(EDIT);
    expect(await guards.canCurrentUserEditUserProfile(them)).toBeDefined();
  });

  test("only your own password needs the current one", async () => {
    asContributor(EDIT);
    expect(
      (await guards.canCurrentUserEditUserProfile(them))
        ?.canEditPasswordNoConfirmation
    ).toBe(true);
  });

  test("canPromote is false without promote_users", async () => {
    asContributor(EDIT);
    expect((await guards.canCurrentUserEditUserProfile(them))?.canPromote).toBe(
      false
    );
  });

  test("canPromote is false for an admin subject with a non-admin actor", async () => {
    asContributor(EDIT, PROMOTE);
    expect(
      (await guards.canCurrentUserEditUserProfile(anAdmin))?.canPromote
    ).toBe(false);
  });

  test("an admin may promote an admin", async () => {
    asAdmin(EDIT, PROMOTE);
    expect(
      (await guards.canCurrentUserEditUserProfile(anAdmin))?.canPromote
    ).toBe(true);
  });
});

describe("canCurrentUserEndUserSession", () => {
  // Rides on the profile access, so it must refuse and permit alongside it.
  test("follows the profile access", async () => {
    asContributor();
    expect(await guards.canCurrentUserEndUserSession(them)).toBeUndefined();
    expect(await guards.canCurrentUserEndUserSession(me)).toBeDefined();
  });
});

describe("canCurrentUserPromoteUser", () => {
  test("a missing subject is refused", async () => {
    asContributor(PROMOTE);
    expect(await guards.canCurrentUserPromoteUser(undefined)).toBeUndefined();
  });

  test("refuses without promote_users", async () => {
    asContributor();
    expect(await guards.canCurrentUserPromoteUser(them)).toBeUndefined();
  });

  test("a non-admin cannot promote an admin", async () => {
    asContributor(PROMOTE);
    expect(await guards.canCurrentUserPromoteUser(anAdmin)).toBeUndefined();
  });

  test("an admin can", async () => {
    asAdmin(PROMOTE);
    expect(await guards.canCurrentUserPromoteUser(anAdmin)).toBe(true);
  });

  test("a non-admin subject is not protected by that rule", async () => {
    asContributor(PROMOTE);
    expect(await guards.canCurrentUserPromoteUser(them)).toBe(true);
  });
});

describe("canCurrentUserDeleteUser", () => {
  test("a missing subject is refused", async () => {
    asAdmin(DELETE);
    expect(await guards.canCurrentUserDeleteUser(undefined)).toBeUndefined();
  });

  // Was the "capability" refusal: lacking it now 404s the screen rather than
  // explaining itself.
  test("refuses without delete_users, with no message", async () => {
    asContributor();
    expect(await guards.canCurrentUserDeleteUser(them)).toBeUndefined();
  });

  test("allows the ordinary case", async () => {
    asAdmin(DELETE);
    expect(await guards.canCurrentUserDeleteUser(them)).toEqual({
      canDelete: true,
    });
  });

  test("refuses a non-admin deleting an admin", async () => {
    asContributor(DELETE);
    const access = await guards.canCurrentUserDeleteUser(anAdmin);
    expect(access?.canDelete).toBe(false);
    expect(access?.refusal).toBe("admin-subject");
    expect(access?.refusalMessage).toBe(
      guards.USER_DELETE_REFUSAL_MESSAGE["admin-subject"]
    );
  });

  test("refuses the last admin, even to an admin", async () => {
    asAdmin(DELETE);
    countUsersWithRoleMock.mockResolvedValue(1);
    const access = await guards.canCurrentUserDeleteUser(anAdmin);
    expect(access?.canDelete).toBe(false);
    expect(access?.refusal).toBe("last-admin");
  });

  test("an admin may delete another admin while others remain", async () => {
    asAdmin(DELETE);
    countUsersWithRoleMock.mockResolvedValue(2);
    expect(await guards.canCurrentUserDeleteUser(anAdmin)).toEqual({
      canDelete: true,
    });
  });

  // What the old Number.POSITIVE_INFINITY sentinel expressed at each call site.
  test("a non-admin subject counts no admins", async () => {
    asAdmin(DELETE);
    await guards.canCurrentUserDeleteUser(them);
    expect(countUsersWithRoleMock).not.toHaveBeenCalled();
  });

  // The capability is checked before the subject's role, so someone holding
  // nothing is refused the same way whoever they aimed at.
  test("the capability is refused before the admin-subject rule", async () => {
    asContributor();
    expect(await guards.canCurrentUserDeleteUser(anAdmin)).toBeUndefined();
  });
});
