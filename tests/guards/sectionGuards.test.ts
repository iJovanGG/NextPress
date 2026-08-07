import { describe, expect, test, vi, beforeEach } from "vitest";
import { CoreCapabilities } from "NextPress/authorization/capabilityKeys";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Only the session is stood in for; these guards read no database. The role
// registry is real, so the capability each guard names has to be one a role
// can actually hold.
const currentUserMock = vi.fn();

vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: () => currentUserMock(),
}));

const guards = await import("NextPress/guards/sectionGuards");

// Each guard paired with the one capability it must gate on. The wrong member
// of CoreCapabilities is the only mistake a one-line delegation can make, and
// it would hand every templates holder the plugins screen.
const SECTIONS = [
  ["manage options", guards.canCurrentUserManageOptions, CoreCapabilities.ManageOptions],
  ["manage plugins", guards.canCurrentUserManagePlugins, CoreCapabilities.ManagePlugins],
  ["manage templates", guards.canCurrentUserManageTemplates, CoreCapabilities.ManageTemplates],
] as const;

function signedInHolding(...caps: string[]) {
  nextpressRegistries.roles.register(testAddon("test", { roles: [
    { name: "test:role", label: "Role", capabilities: caps },
  ] }));
  currentUserMock.mockResolvedValue({ userId: "me", userRole: "test:role" });
}

beforeEach(() => {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  currentUserMock.mockReset();
});

describe.each(SECTIONS)("%s", (_label, guard, capability) => {
  test("refuses when signed out", async () => {
    currentUserMock.mockResolvedValue(undefined);
    expect(await guard()).toBe(false);
  });

  test("refuses a role holding nothing", async () => {
    signedInHolding();
    expect(await guard()).toBe(false);
  });

  test("permits the role holding its capability", async () => {
    signedInHolding(capability);
    expect(await guard()).toBe(true);
  });

  test("refuses another section's capability", async () => {
    const others = SECTIONS.map(([, , cap]) => cap).filter(
      (cap) => cap !== capability
    );
    signedInHolding(...others);
    expect(await guard()).toBe(false);
  });
});

// Guards collapsing onto one capability would be invisible above: each would
// still pass its own case.
test("the sections gate on distinct capabilities", () => {
  const caps = SECTIONS.map(([, , capability]) => capability);
  expect(new Set(caps).size).toBe(SECTIONS.length);
});
