import { describe, expect, test, vi, beforeEach } from "vitest";
import { CoreCapabilities } from "NextPress/authorization/capabilityKeys";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Only the session is stood in for; these guards read no database. The role
// registry is real, so the capabilities they name have to be ones a role can
// actually hold.
const currentUserMock = vi.fn();

vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: () => currentUserMock(),
}));

const guards = await import("NextPress/guards/mediaGuards");

const ME = "me";
const SOMEONE_ELSE = "them";

// roles.register unions into an existing role rather than replacing it, so the
// previous test's capabilities would accumulate without this.
function signedInHolding(...caps: string[]) {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  nextpressRegistries.roles.register(testAddon("test", { roles: [
    { name: "test:role", label: "Role", capabilities: caps },
  ] }));
  currentUserMock.mockResolvedValue({ userId: ME, userRole: "test:role" });
}

beforeEach(() => {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  currentUserMock.mockReset();
});

describe("listing", () => {
  test("refuses when signed out", async () => {
    currentUserMock.mockResolvedValue(undefined);
    expect(await guards.canCurrentUserListMedia()).toBeUndefined();
  });

  test("refuses a role holding neither capability", async () => {
    signedInHolding();
    expect(await guards.canCurrentUserListMedia()).toBeUndefined();
  });

  test("scopes an upload-only role to its own uploads", async () => {
    signedInHolding(CoreCapabilities.MediaUpload);

    const access = await guards.canCurrentUserListMedia();

    expect(access?.visibility.authorId).toBe(ME);
  });

  // The whole point of the superset: an unset authorId is what the query reads
  // as "every uploader's".
  test("leaves a manager unscoped", async () => {
    signedInHolding(CoreCapabilities.ManageMedia);

    const access = await guards.canCurrentUserListMedia();

    expect(access?.visibility.authorId).toBeUndefined();
  });
});

describe("uploading", () => {
  test("refuses when signed out", async () => {
    currentUserMock.mockResolvedValue(undefined);
    expect(await guards.canCurrentUserUploadMedia()).toBeUndefined();
  });

  test("refuses a role holding neither capability", async () => {
    signedInHolding();
    expect(await guards.canCurrentUserUploadMedia()).toBeUndefined();
  });

  test("permits the upload capability, reporting who to stamp the record with", async () => {
    signedInHolding(CoreCapabilities.MediaUpload);
    expect(await guards.canCurrentUserUploadMedia()).toEqual({ authorId: ME });
  });

  test("permits a manager holding only the superset", async () => {
    signedInHolding(CoreCapabilities.ManageMedia);
    expect(await guards.canCurrentUserUploadMedia()).toEqual({ authorId: ME });
  });
});

describe("managing one record", () => {
  test("refuses when signed out", async () => {
    currentUserMock.mockResolvedValue(undefined);
    expect(await guards.canCurrentUserManageMedia({ userId: ME })).toBe(false);
  });

  // The action loads the record first, so an unknown id arrives as undefined and
  // must read the same as a refusal.
  test("refuses a missing record", async () => {
    signedInHolding(CoreCapabilities.ManageMedia);
    expect(await guards.canCurrentUserManageMedia(undefined)).toBe(false);
  });

  test("permits an uploader their own record", async () => {
    signedInHolding(CoreCapabilities.MediaUpload);
    expect(await guards.canCurrentUserManageMedia({ userId: ME })).toBe(true);
  });

  test("refuses an uploader someone else's record", async () => {
    signedInHolding(CoreCapabilities.MediaUpload);
    expect(await guards.canCurrentUserManageMedia({ userId: SOMEONE_ELSE })).toBe(false);
  });

  // Records predating the column belong to nobody, so the tier that only reaches
  // its own uploads reaches none of them.
  test("refuses an uploader an unowned record", async () => {
    signedInHolding(CoreCapabilities.MediaUpload);
    expect(await guards.canCurrentUserManageMedia({ userId: null })).toBe(false);
  });

  test("permits a manager someone else's record", async () => {
    signedInHolding(CoreCapabilities.ManageMedia);
    expect(await guards.canCurrentUserManageMedia({ userId: SOMEONE_ELSE })).toBe(
      true
    );
  });

});
