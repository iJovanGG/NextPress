import {
  loadAddonFunction,
  MissingAddonExportError,
} from "NextPress/addon-runtime/loadAddonFunction";
import { parseOptionsSource } from "NextPress/page-builder/element-settings/settingsTypes";
import {
  API_METHODS,
  type ApiHandler,
  type ApiMethod,
  type ApiRouteDeclaration,
} from "NextPress/registries/types/apiRoutes";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";

// A passive store: addonManager reads the manifests and pushes only active
// addons' routes here.

// What an addon declares, plus the addon that owns it. Holds the handler's
// declared source, never the function -- resolving it is a per-request concern.
export interface RegisteredApiRoute extends ApiRouteDeclaration {
  addonName: string;
  owner: string;
}

// Served at /api/<path>, so a path is one namespace across every addon. One
// path may be declared once per verb, each with its own handler.
export function routeKey(routePath: string, method: string): string {
  return `${method.toUpperCase()} ${normalisePath(routePath)}`;
}

// Core's own /api/* routes, which no addon route may shadow.
const RESERVED_SEGMENTS = new Set(["auth", "media", "action"]);

function normalisePath(routePath: string): string {
  return routePath.replace(/^\/+|\/+$/g, "");
}

// In-manifest problems first, then keys another owner holds.
function routeConflicts(addon: ActivatedAddon, held: AddonKeyedMap<RegisteredApiRoute>): string[] {
  const failures: string[] = [];
  const seen = new Set<string>();

  for (const route of addon.manifest.apiRoutes ?? []) {
    if (typeof route?.path !== "string" || route.path === "") {
      failures.push("api route without a path");
      continue;
    }
    if (!API_METHODS.includes(route.method as ApiMethod)) {
      failures.push(
        `api route "${route.path}": method must be one of ${API_METHODS.join(", ")}`
      );
      continue;
    }
    if (typeof route.handler !== "string" || !parseOptionsSource(route.handler)) {
      failures.push(
        `api route "${route.path}": handler must be "file:<path>;function:<export>"`
      );
      continue;
    }

    const [first] = normalisePath(route.path).split("/");
    if (RESERVED_SEGMENTS.has(first)) {
      failures.push(`api route "${route.path}": /api/${first} is reserved`);
      continue;
    }

    const key = routeKey(route.path, route.method);
    if (seen.has(key)) {
      failures.push(`duplicate api route: ${route.method} ${route.path}`);
      continue;
    }
    seen.add(key);

    const owner = held.get(key)?.owner;
    if (owner && owner !== addon.key) failures.push(`api route "${key}" is already registered`);
  }

  return failures;
}

export class ApiRouteRegistry implements AddonRegistry {
  private routes = new AddonKeyedMap<RegisteredApiRoute>();

  findConflicts(addon: ActivatedAddon): string[] {
    return routeConflicts(addon, this.routes);
  }

  register(addon: ActivatedAddon): void {
    for (const route of addon.manifest.apiRoutes ?? []) {
      this.routes.set(
        addon.key,
        routeKey(route.path, route.method),
        { ...route, addonName: addon.name, owner: addon.key }
      );
    }
  }

  unregisterAddon(addonKey: string): void {
    this.routes.deleteAddon(addonKey);
  }

  get(key: string): RegisteredApiRoute | undefined {
    return this.routes.get(key);
  }

  values(): RegisteredApiRoute[] {
    return this.routes.values();
  }

  // Which verbs a path actually declares, so a mismatch answers 405 with a
  // truthful Allow header rather than a bare 404.
  methodsFor(routePath: string): ApiMethod[] {
    const wanted = normalisePath(routePath);
    return this.values()
      .filter((route) => normalisePath(route.path) === wanted)
      .map((route) => route.method);
  }
}

// Resolves a declared handler to the function itself. The file is the
// absolute path activation checked.
export async function resolveApiHandler(
  route: RegisteredApiRoute
): Promise<ApiHandler | undefined> {
  if (!parseOptionsSource(route.handler)) return undefined;

  try {
    return await loadAddonFunction<ApiHandler>(route.handler);
  } catch (error) {
    if (!(error instanceof MissingAddonExportError)) {
      console.warn(`[nextpress] api route "${route.path}" failed to load:`, error);
    }
    return undefined;
  }
}
