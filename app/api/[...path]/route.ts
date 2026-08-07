import { handleApiRequest } from "NextPress/addons/managers/apiManager";
import { handleRoute } from "NextPress/routing/routeHandler";
import { API_PREFIX } from "NextPress/routing/routeRegistry";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// One catch-all for every plugin API route. Core owns the URL space; the
// plugin that declared the route owns the handler, so nothing plugin-specific
// lives in app/.
//
// Every verb funnels through the same dispatcher -- the registry decides which
// ones a route actually accepts, and answers 405 for the rest.
//
// routeRegistry is asked first and apiRegistry serves the miss: core's routes
// have moved, addons have not. The fallthrough goes when they do.

async function dispatch(
  request: Request,
  ctx: RouteContext<"/api/[...path]">
): Promise<Response> {
  const { path } = await ctx.params;
  const full = [API_PREFIX, ...path].join("/");

  if (nextpressRegistries.routes.find(request.method, full)) return handleRoute(request, full);

  return handleApiRequest(request, path);
}

export const GET = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
