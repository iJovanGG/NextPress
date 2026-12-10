import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { hasRouteCdnTags } from "NextPress/db/queries/routeCdnTags";

// `proxy.ts`, not `middleware.ts`: Next 16 renamed the convention.

const CDN_MAX_AGE_SECONDS = 86400;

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
  const response = NextResponse.next();
  if (process.env.CDN_CACHE !== "1" || getSessionCookie(request)) return response;

  try {
    if (!(await hasRouteCdnTags(request.nextUrl.pathname))) return response;
  } catch {
    return response;
  }

  // Not Cache-Control: Next sets no-store on a dynamic page, and browsers ignore this header.
  response.headers.set("Cloudflare-CDN-Cache-Control", `max-age=${CDN_MAX_AGE_SECONDS}`);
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
