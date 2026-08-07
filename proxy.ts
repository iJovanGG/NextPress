import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// `proxy.ts`, not `middleware.ts`: Next 16 renamed the convention.
//
// An optimistic check only -- it reads the cookie and never the database,
// because this runs on every request including prefetches. A cookie can be
// forged; what actually protects /cpanel is the session check in its layout
// and the requireSession() call in each server action.
export function proxy(request: NextRequest): NextResponse {
  if (getSessionCookie(request)) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: "/cpanel/:path*",
};
