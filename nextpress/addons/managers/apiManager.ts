import { resolveApiHandler, routeKey } from "NextPress/registries/apiRegistry";
import { currentUserCan } from "NextPress/authorization/capabilities";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Dispatches an /api/* request to the addon that declared it. A manager, not a
// registry: it is invoked by a request and runs plugin code.
//
// Everything it can reach is what the registry holds, so a URL can name a route
// but never a file.

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

// The segments after /api are the route's own path; no addon name is in it.
export async function handleApiRequest(
  request: Request,
  segments: string[]
): Promise<Response> {
  const routePath = segments.join("/");
  const route = nextpressRegistries.apiRoutes.get(routeKey(routePath, request.method));

  if (!route) {
    // The path may still exist under another verb, which is a 405 rather than
    // a 404 -- and the Allow header names exactly what was declared.
    const allowed = nextpressRegistries.apiRoutes.methodsFor(routePath);
    if (allowed.length > 0) {
      return new Response(JSON.stringify({ error: "method not allowed" }), {
        status: 405,
        headers: {
          "Content-Type": "application/json",
          Allow: allowed.join(", "),
        },
      });
    }
    return json({ error: "not found" }, 404);
  }
  if (!(await currentUserCan(route.capability))) {
    return json({ error: "not authorised" }, 403);
  }

  const handler = await resolveApiHandler(route);
  if (!handler) {
    return json({ error: "handler could not be loaded" }, 500);
  }

  try {
    return await handler(request);
  } catch (error) {
    // A handler that throws is a bug, not a rejection. The message is logged
    // rather than returned, so an internal detail never reaches the caller.
    console.error(
      `[nextpress] api "${route.method} ${route.path}" threw:`,
      error
    );
    return json({ error: "the request failed" }, 500);
  }
}
