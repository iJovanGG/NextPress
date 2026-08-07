// The verbs a plugin may declare a route for.
export const API_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type ApiMethod = (typeof API_METHODS)[number];

// One API route as a plugin declares it in its manifest. One route is one
// method and one handler: a handler that branched on the verb would accept
// requests it never implemented, and the registry could not tell which verbs
// were genuinely supported.
export interface ApiRouteDeclaration {
  // "comments" is served at /api/comments, so a path is unique across every
  // addon. May contain slashes for deeper paths.
  path: string;
  method: ApiMethod;
  // "file:<path>;function:<export>", the same shape a select setting uses for
  // its options loader.
  handler: string;
  // Checked before the handler is loaded. Absent means unauthenticated callers
  // are allowed, which is the current default until auth lands.
  capability?: string;
}

// A plugin's handler: a route handler in the ordinary Next shape, so a plugin
// author writes what they would write in app/.
export type ApiHandler = (request: Request) => Promise<Response> | Response;
