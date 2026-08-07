import { describe, expect, test, beforeEach } from "vitest";
import { RouteRegistry, routeKey } from "NextPress/routing/routeRegistry";
import { PUBLIC_ROUTE } from "NextPress/routing/types";

// One registry for the file; every test clears the owners it uses first.
const registry = new RouteRegistry();
const OWNER = "test";
const OTHER = "test:other";

const ok = () => new Response("ok");

function decl(overrides: Partial<Parameters<RouteRegistry["addApi"]>[1]> = {}) {
  return {
    path: "thing",
    method: "GET" as const,
    capability: "manage_options",
    handler: ok,
    ...overrides,
  };
}

beforeEach(() => {
  registry.removeOwner(OWNER);
  registry.removeOwner(OTHER);
});

describe("keying", () => {
  test("normalises leading and trailing slashes", () => {
    expect(routeKey("get", "/a/b/")).toBe("GET a/b");
  });

  test("a path is findable under the method it declared", () => {
    registry.addApi(OWNER, decl({ path: "widgets" }));

    expect(registry.find("GET", "api/widgets")).toBeDefined();
    expect(registry.find("DELETE", "api/widgets")).toBeUndefined();
  });

  // Folding method into the value rather than the key would make these one
  // route, and a REST-shaped path impossible.
  test("one path holds a route per method", () => {
    registry.addApi(OWNER, decl({ path: "widgets", method: "GET" }));
    registry.addApi(OWNER, decl({ path: "widgets", method: "DELETE" }));

    expect(registry.methodsFor("api/widgets")).toEqual(["GET", "DELETE"]);
  });
});

describe("prefixing", () => {
  test("addWebhook prefixes a bare path", () => {
    registry.addWebhook(OWNER, decl({ path: "uploadComplete" }));
    expect(registry.find("GET", "webhooks/uploadComplete")).toBeDefined();
  });

  // An author who writes the prefix means the same route as one who does not.
  test("an already-prefixed path is not prefixed twice", () => {
    registry.addWebhook(OWNER, decl({ path: "webhooks/uploadComplete" }));

    expect(registry.find("GET", "webhooks/uploadComplete")).toBeDefined();
    expect(registry.find("GET", "webhooks/webhooks/uploadComplete")).toBeUndefined();
  });

  test("the two prefixes do not collide", () => {
    registry.addApi(OWNER, decl({ path: "thing" }));
    registry.addWebhook(OWNER, decl({ path: "thing" }));

    expect(registry.find("GET", "api/thing")).toBeDefined();
    expect(registry.find("GET", "webhooks/thing")).toBeDefined();
  });
});

describe("uniqueness", () => {
  test("a second claim on one method and path throws", () => {
    registry.addApi(OWNER, decl({ path: "widgets" }));

    expect(() => registry.addApi(OTHER, decl({ path: "widgets" }))).toThrow(
      /already registered by "test"/
    );
  });

  test("the same owner cannot claim its own route twice", () => {
    registry.addApi(OWNER, decl({ path: "widgets" }));
    expect(() => registry.addApi(OWNER, decl({ path: "widgets" }))).toThrow();
  });

  test("a rejected claim leaves the holder's route intact", () => {
    registry.addApi(OWNER, decl({ path: "widgets", capability: "manage_media" }));
    expect(() => registry.addApi(OTHER, decl({ path: "widgets" }))).toThrow();

    expect(registry.find("GET", "api/widgets")?.owner).toBe(OWNER);
    expect(registry.find("GET", "api/widgets")?.capability).toBe("manage_media");
  });
});

describe("declaration", () => {
  // currentUserCan permits a falsy name, so an empty capability would be a
  // public route nobody wrote down.
  test("an empty capability throws", () => {
    expect(() => registry.addApi(OWNER, decl({ capability: "" }))).toThrow(
      /declares no capability/
    );
  });

  test("PUBLIC_ROUTE is accepted", () => {
    registry.addApi(OWNER, decl({ capability: PUBLIC_ROUTE }));
    expect(registry.find("GET", "api/thing")?.capability).toBe(PUBLIC_ROUTE);
  });

  test("an empty path throws", () => {
    expect(() => registry.addApi(OWNER, decl({ path: "/" }))).toThrow(/empty path/);
  });

  test("an unknown method throws", () => {
    expect(() => registry.addApi(OWNER, decl({ method: "TRACE" as never }))).toThrow(
      /unknown method/
    );
  });
});

describe("removal", () => {
  test("removes one owner's routes and no one else's", () => {
    registry.addApi(OWNER, decl({ path: "mine" }));
    registry.addApi(OTHER, decl({ path: "theirs" }));

    registry.removeOwner(OWNER);

    expect(registry.find("GET", "api/mine")).toBeUndefined();
    expect(registry.find("GET", "api/theirs")).toBeDefined();
  });

  // Deactivation must free the path, or reactivating collides with itself.
  test("a removed path can be claimed again", () => {
    registry.addApi(OWNER, decl({ path: "widgets" }));
    registry.removeOwner(OWNER);

    expect(() => registry.addApi(OTHER, decl({ path: "widgets" }))).not.toThrow();
  });

  test("registeredRoutes lists what is held", () => {
    registry.addApi(OWNER, decl({ path: "a" }));
    registry.addApi(OWNER, decl({ path: "b" }));

    const paths = registry.values()
      .filter((route) => route.owner === OWNER)
      .map((route) => route.path);

    expect(paths.sort()).toEqual(["api/a", "api/b"]);
  });
});
