// The 429 answer of a route for a blocked hit. `Retry-After` tells a client when to send again.
export function rateLimitedResponse(body: unknown, retryAfterSeconds: number): Response {
  return Response.json(body, { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } });
}
