import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import {
  ROUTE_METHODS,
  type RegisteredRoute,
  type RouteDeclaration,
  type RouteMethod,
} from "NextPress/routing/types";

// Every route the app serves outside app/, in one map keyed by the full path.
//
// The URL space is flat: the key is the whole path, not a path under an owner,
// which is what makes "this route is taken" a question with one answer.

// Prefix, not namespace: each one is a real folder in app/ holding a catch-all
// that calls the dispatcher. A path cannot be served unless its prefix has one.
export const API_PREFIX = "api";
export const WEBHOOK_PREFIX = "webhooks";

function normalisePath(path: string): string {
  return path.replace(/^\/+|\/+$/g, "");
}

// Method belongs in the key, not beside it: GET and DELETE on one path are two
// routes, and folding them together would make the Allow header a guess.
export function routeKey(method: string, path: string): string {
  return `${method.toUpperCase()} ${normalisePath(path)}`;
}

// Checked before prefixing: an empty path would otherwise become the bare
// prefix and register a route at /api itself.
function prefixed(prefix: string, path: string): string {
  const clean = normalisePath(path);

  if (!clean) {
    throw new Error(`[nextpress] route has an empty path under "${prefix}"`);
  }

  return clean === prefix || clean.startsWith(`${prefix}/`)
    ? clean
    : `${prefix}/${clean}`;
}

export class RouteRegistry {
  private routes = new AddonKeyedMap<RegisteredRoute>();

  addApi(owner: string, route: RouteDeclaration): void {
    this.add(owner, { ...route, path: prefixed(API_PREFIX, route.path) });
  }

  addWebhook(owner: string, route: RouteDeclaration): void {
    this.add(owner, { ...route, path: prefixed(WEBHOOK_PREFIX, route.path) });
  }

  find(method: string, path: string): RegisteredRoute | undefined {
    return this.routes.get(routeKey(method, path));
  }

  // The verbs actually declared for a path, so a miss can answer 405 with a
  // truthful Allow rather than 404ing a path that plainly exists.
  methodsFor(path: string): RouteMethod[] {
    return ROUTE_METHODS.filter((method) => this.routes.has(routeKey(method, path)));
  }

  removeOwner(owner: string): void {
    this.routes.deleteAddon(owner);
  }

  values(): RegisteredRoute[] {
    return this.routes.values();
  }

  // Throws rather than reporting a failure the way the manifest registries do:
  // these are registered imperatively at boot, so a collision is a bug in core,
  // not an addon shipping a bad manifest.
  private add(owner: string, route: RouteDeclaration): void {
    const path = normalisePath(route.path);

    if (!path) {
      throw new Error(`[nextpress] route for "${owner}" has an empty path`);
    }

    // currentUserCan permits when the name is falsy, so an empty capability is a
    // public route nobody declared. Refused here rather than at dispatch.
    if (!route.capability) {
      throw new Error(
        `[nextpress] route "${path}" declares no capability -- name one, or PUBLIC_ROUTE`
      );
    }

    if (!ROUTE_METHODS.includes(route.method)) {
      throw new Error(
        `[nextpress] route "${path}" declares unknown method "${route.method}"`
      );
    }

    const key = routeKey(route.method, path);
    const held = this.routes.get(key);

    if (held) {
      throw new Error(
        `[nextpress] route "${key}" is already registered by "${held.owner}"`
      );
    }

    this.routes.set(owner, key, { ...route, path, owner });
  }
}
