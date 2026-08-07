// The verbs a route may be declared for. Same set apiRoutes.ts allows; spelled
// out here so this folder does not depend on the registries it will replace.
export const ROUTE_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type RouteMethod = (typeof ROUTE_METHODS)[number];

// A route handler in the ordinary Next shape, so what is registered is what an
// author would have written in app/.
export type RouteHandler = (request: Request) => Promise<Response> | Response;

// What a capability field may say. A name is a capability the caller must
// hold; PUBLIC_ROUTE says the route is open on purpose.
//
// There is no "absent means public": that is how /cpanel/migrate and four
// plugin actions shipped with no check at all. An open route states it.
export const PUBLIC_ROUTE = "public";

export interface RouteDeclaration {
  // The path the route is served at, without a leading slash. addApi and
  // addWebhook prefix this when it is not already prefixed.
  path: string;
  method: RouteMethod;
  capability: string | typeof PUBLIC_ROUTE;
  handler: RouteHandler;
}

export interface RegisteredRoute extends RouteDeclaration {
  owner: string;
}
