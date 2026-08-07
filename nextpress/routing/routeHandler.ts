import { PUBLIC_ROUTE } from "NextPress/routing/types";
import { currentUserCan } from "NextPress/authorization/capabilities";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Dispatches a request to the route that claimed its path. The acting half of
// this folder: routeRegistry holds what is declared, this runs it.
//
// One capability rule, unlike the three the old managers grew: a route names a
// capability the caller must hold, or says PUBLIC_ROUTE. Nothing is permitted
// by omission -- the declaration cannot leave the question unanswered.

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

// `path` is the whole route path including its prefix, rebuilt by the catch-all
// that received it.
export async function handleRoute(
  request: Request,
  path: string
): Promise<Response> {
  const route = nextpressRegistries.routes.find(request.method, path);

  if (!route) {
    // Declared under another verb: a 405 naming what is allowed, not a 404 for
    // a path that plainly exists.
    const allowed = nextpressRegistries.routes.methodsFor(path);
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

  // A public route still reaches its handler, which may authenticate by other
  // means -- a webhook checks a shared secret, and has no session to read.
  if (route.capability !== PUBLIC_ROUTE) {
    if (!(await currentUserCan(route.capability))) {
      return json({ error: "not authorised" }, 403);
    }
  }

  try {
    return await route.handler(request);
  } catch (error) {
    // A handler that throws is a bug, not a rejection. Logged rather than
    // returned, so an internal detail never reaches the caller.
    console.error(`[nextpress] route "${route.method} ${route.path}" threw:`, error);
    return json({ error: "the request failed" }, 500);
  }
}
