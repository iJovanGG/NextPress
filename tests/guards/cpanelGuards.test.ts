import { beforeEach, describe, expect, test, vi } from "vitest";
import { CoreCapabilities } from "NextPress/authorization/capabilityKeys";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Only the session is stood in for. The role registry is real, so the
// capability name the guard asks for is the name a role must register.
const currentUserMock = vi.fn();

vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: () => currentUserMock(),
}));

const guards = await import("NextPress/guards/cpanelGuards");

function signedInAs(role: string, ...caps: string[]) {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  nextpressRegistries.roles.register(
    testAddon("test", { roles: [{ name: role, label: role, capabilities: caps }] })
  );
  currentUserMock.mockResolvedValue({ userId: "me", userRole: role });
}

beforeEach(() => {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  currentUserMock.mockReset();
});

describe("canCurrentUserAccessCpanel", () => {
  test("a signed-out user has no access", async () => {
    currentUserMock.mockResolvedValue(undefined);

    expect(await guards.canCurrentUserAccessCpanel()).toBe(false);
  });

  test("a signed-in user without cpanelAccess has no access", async () => {
    signedInAs("test:reader", CoreCapabilities.ManageMedia);

    expect(await guards.canCurrentUserAccessCpanel()).toBe(false);
  });

  test("a signed-in user with cpanelAccess has access", async () => {
    signedInAs("test:staff", CoreCapabilities.CpanelAccess);

    expect(await guards.canCurrentUserAccessCpanel()).toBe(true);
  });
});
