import { describe, expect, test, vi, beforeEach } from "vitest";
import { PUBLIC_ROUTE } from "NextPress/routing/types";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Only the session is stood in for; the registry and the role registry are
// real, so a capability a route names has to be one a role can hold.
const currentUserMock = vi.fn();

vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: () => currentUserMock(),
}));

const { handleRoute } = await import("NextPress/routing/routeHandler");

const OWNER = "test";
const CAP = "manage_options";

function signedInHolding(...caps: string[]) {
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  nextpressRegistries.roles.register(testAddon("test", { roles: [
    { name: "test:role", label: "Role", capabilities: caps },
  ] }));
  currentUserMock.mockResolvedValue({ userId: "me", userRole: "test:role" });
}

function get(path: string, method = "GET") {
  return new Request(`https://example.test/${path}`, { method });
}

beforeEach(() => {
  nextpressRegistries.routes.removeOwner(OWNER);
  nextpressRegistries.roles.unregisterAddon("plugin:test");
  currentUserMock.mockReset();
  currentUserMock.mockResolvedValue(undefined);
});

describe("dispatch", () => {
  test("404s a path no route claimed", async () => {
    const response = await handleRoute(get("api/nothing"), "api/nothing");
    expect(response.status).toBe(404);
  });

  test("reaches the handler that claimed the path", async () => {
    nextpressRegistries.routes.addApi(OWNER, {
      path: "open",
      method: "GET",
      capability: PUBLIC_ROUTE,
      handler: () => new Response("reached"),
    });

    const response = await handleRoute(get("api/open"), "api/open");

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("reached");
  });

  // The path exists, so answering 404 would be a lie the Allow header can tell
  // the truth about.
  test("405s a declared path asked with the wrong verb", async () => {
    nextpressRegistries.routes.addApi(OWNER, {
      path: "open",
      method: "GET",
      capability: PUBLIC_ROUTE,
      handler: () => new Response("reached"),
    });

    const response = await handleRoute(
      get("api/open", "DELETE"),
      "api/open"
    );

    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET");
  });

  test("a handler that throws becomes an opaque 500", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    nextpressRegistries.routes.addApi(OWNER, {
      path: "boom",
      method: "GET",
      capability: PUBLIC_ROUTE,
      handler: () => {
        throw new Error("the secret internal reason");
      },
    });

    const response = await handleRoute(get("api/boom"), "api/boom");

    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret internal reason");
    logged.mockRestore();
  });
});

describe("authorisation", () => {
  test("refuses a caller without the capability", async () => {
    signedInHolding();
    nextpressRegistries.routes.addApi(OWNER, {
      path: "guarded",
      method: "GET",
      capability: CAP,
      handler: () => new Response("reached"),
    });

    const response = await handleRoute(get("api/guarded"), "api/guarded");
    expect(response.status).toBe(403);
  });

  test("permits a caller holding it", async () => {
    signedInHolding(CAP);
    nextpressRegistries.routes.addApi(OWNER, {
      path: "guarded",
      method: "GET",
      capability: CAP,
      handler: () => new Response("reached"),
    });

    const response = await handleRoute(get("api/guarded"), "api/guarded");
    expect(response.status).toBe(200);
  });

  test("refuses a signed-out caller", async () => {
    nextpressRegistries.routes.addApi(OWNER, {
      path: "guarded",
      method: "GET",
      capability: CAP,
      handler: () => new Response("reached"),
    });

    const response = await handleRoute(get("api/guarded"), "api/guarded");
    expect(response.status).toBe(403);
  });

  test("the handler never runs when the capability is refused", async () => {
    signedInHolding();
    const handler = vi.fn(() => new Response("reached"));
    nextpressRegistries.routes.addApi(OWNER, {
      path: "guarded",
      method: "GET",
      capability: CAP,
      handler,
    });

    await handleRoute(get("api/guarded"), "api/guarded");

    expect(handler).not.toHaveBeenCalled();
  });
});
