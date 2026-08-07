import { handleRoute } from "NextPress/routing/routeHandler";
import { WEBHOOK_PREFIX } from "NextPress/routing/routeRegistry";

// The mount point for webhook routes. A prefix needs a real folder here --
// routeRegistry holds the path, but only a route file makes Next serve it, and
// a root catch-all would take the public page router's URLs with it.
//
// Every verb funnels through the dispatcher; the registry decides which a path
// accepts and answers 405 for the rest.

async function dispatch(
  request: Request,
  ctx: RouteContext<"/webhooks/[...path]">
): Promise<Response> {
  const { path } = await ctx.params;
  return handleRoute(request, [WEBHOOK_PREFIX, ...path].join("/"));
}

export const GET = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
