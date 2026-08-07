import { afterEach, expect, test } from "vitest";
import { routeKey } from "NextPress/registries/apiRegistry";
import type { ApiRouteDeclaration } from "NextPress/registries/types/apiRoutes";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const routes = () => nextpressRegistries.apiRoutes;

const withRoutes = (name: string, apiRoutes: ApiRouteDeclaration[]) =>
  testAddon(name, { apiRoutes });

const get = (path: string): ApiRouteDeclaration => ({
  path,
  method: "GET",
  handler: "file:api.server.mjs;function:go",
});

afterEach(() => {
  routes().unregisterAddon("plugin:a");
  routes().unregisterAddon("plugin:b");
});

test("the key is the method and the path, with no addon name", () => {
  routes().register(withRoutes("a", [get("/comments/")]));
  expect(routes().get(routeKey("comments", "get"))?.owner).toBe("plugin:a");
});

test("a path another addon holds is refused", () => {
  routes().register(withRoutes("a", [get("comments")]));
  expect(routes().findConflicts(withRoutes("b", [get("comments")]))).toEqual([
    'api route "GET comments" is already registered',
  ]);
});

test("core's /api segments are reserved", () => {
  for (const path of ["auth/x", "media", "action/y"]) {
    expect(routes().findConflicts(withRoutes("a", [get(path)]))[0]).toContain("is reserved");
  }
});

test("the methods of a path come from every addon", () => {
  routes().register(withRoutes("a", [get("comments")]));
  routes().register(withRoutes("b", [{ ...get("comments"), method: "POST" }]));
  expect(routes().methodsFor("comments").sort()).toEqual(["GET", "POST"]);
});
