import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { getRouteCdnTags } from "NextPress/db/queries/routeCdnTags";
import { CDN_TAGGED_HEADER, cacheTagsFor } from "NextPress/cdn/cacheTags";
import { cdnCacheSeconds } from "NextPress/cdn/cdnPurgeConfig";

// `proxy.ts`, not `middleware.ts`: Next 16 renamed the convention.

function isCpanel(pathname: string): boolean {
  return pathname === "/cpanel" || pathname.startsWith("/cpanel/");
}

// An optimistic check only -- it reads the cookie and never the database,
// because this runs on every request including prefetches. A cookie can be
// forged; what actually protects /cpanel is the session check in its layout
// and the requireSession() call in each server action.
function guardCpanel(request: NextRequest): NextResponse {
  if (getSessionCookie(request)) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

// Cloudflare caches the page only when its tags are recorded, so a purge can always find it.
// Reads the table itself: the proxy shares no module state with the app.
async function allowCdnCache(request: NextRequest): Promise<NextResponse> {
  // The header comes from this proxy only, so a visitor's copy of it is always dropped.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(CDN_TAGGED_HEADER);
  const plain = () => NextResponse.next({ request: { headers: requestHeaders } });

  if (process.env.CDN_CACHE !== "1" || getSessionCookie(request)) return plain();

  const path = request.nextUrl.pathname;
  let storedTags: string[] | undefined;
  try {
    storedTags = await getRouteCdnTags(path);
  } catch {
    return plain();
  }
  if (storedTags === undefined) return plain();

  // The render tells tags that a change deleted meanwhile from tags that never existed.
  requestHeaders.set(CDN_TAGGED_HEADER, "1");
  const response = plain();

  // Not Cache-Control: Next sets no-store on a dynamic page, and browsers ignore this header.
  response.headers.set("Cloudflare-CDN-Cache-Control", `max-age=${cdnCacheSeconds()}`);
  // Cloudflare removes this header before the response reaches the visitor.
  response.headers.set("Cache-Tag", cacheTagsFor(path, storedTags).join(","));
  return response;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  if (isCpanel(request.nextUrl.pathname)) return guardCpanel(request);
  return allowCdnCache(request);
}

// The public paths, and /cpanel for its login check. A path with a file extension is a file.
export const config = {
  matcher: [
    "/cpanel/:path*",
    "/((?!(?:cpanel|actions|api|_next|nextpress|plugin)(?:/|$)|.*\\.).*)",
  ],
};
