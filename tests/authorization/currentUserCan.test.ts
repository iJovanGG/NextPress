import { describe, expect, test, vi, beforeEach } from "vitest";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Only the session is stood in for. The registry is real, so this exercises
// the same roleHasCaps the rest of the app calls.
const currentUserMock = vi.fn();

vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: () => currentUserMock(),
}));

const { currentUserCan } = await import(
  "NextPress/authorization/capabilities"
);

const holding = (...caps: string[]) => {
  nextpressRegistries.roles.register(testAddon("test", { roles: [
    { name: "test:editor", label: "Editor", capabilities: caps },
  ] }));
  currentUserMock.mockResolvedValue({ userId: "u1", userRole: "test:editor" });
};

beforeEach(() => {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  currentUserMock.mockReset();
  holding("a", "b");
});

describe("currentUserCan", () => {
  test("one held capability passes", async () => {
    expect(await currentUserCan("a")).toBe(true);
  });

  test("one missing capability fails", async () => {
    expect(await currentUserCan("z")).toBe(false);
  });

  test("every capability must be held, not just one", async () => {
    expect(await currentUserCan("a", "b")).toBe(true);
    expect(await currentUserCan("a", "z")).toBe(false);
  });

  // A route that declares no capability is unrestricted -- unlike WordPress's
  // current_user_can, which denies one.
  test("no capability at all permits", async () => {
    expect(await currentUserCan()).toBe(true);
    expect(await currentUserCan(undefined)).toBe(true);
  });

  test("an undefined among real ones is ignored, not treated as denied", async () => {
    expect(await currentUserCan("a", undefined)).toBe(true);
  });

  test("signed out holds nothing", async () => {
    currentUserMock.mockResolvedValue(undefined);
    expect(await currentUserCan("a")).toBe(false);
    // Still permits when nothing is required.
    expect(await currentUserCan()).toBe(true);
  });

  // The session is read once however many capabilities are checked.
  test("one session lookup per call", async () => {
    await currentUserCan("a", "b");
    expect(currentUserMock).toHaveBeenCalledOnce();
  });

  test("a role the registry never declared holds nothing", async () => {
    currentUserMock.mockResolvedValue({ userId: "u1", userRole: "ghost" });

    expect(await currentUserCan("a")).toBe(false);
    expect(await currentUserCan()).toBe(true);
  });
});
