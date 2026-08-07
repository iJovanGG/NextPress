import * as NextNavigation from "next/navigation";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export type NavigationType = "push" | "replace";

export interface NavigationTarget {
  // True when the user must come back to the current page after they sign in.
  returnToPage?: boolean;
  url: string;
  type: NavigationType;
}

const REDIRECT_PREFIX = "NEXT_REDIRECT;";
const ACCESS_PREFIX = "NEXT_HTTP_ERROR_FALLBACK;";

// A handler's next/navigation import is the global the compiler maps it to.
// The bootstrapper fills it when the SSR graph loads, which a fresh server may not have done yet.
export function ensureNavigationGlobal(): void {
  globalThis.__NEXT_NAVIGATION__ ??= NextNavigation;
}

function fixedUrl(specialType: string): string {
  return nextpressRegistries.specialPages.get(specialType)?.staticRoute ?? `/${specialType}`;
}

// The special type each access error goes to, by the status in its digest.
const ACCESS_TARGETS = new Map<string, { specialType: string; returnToPage?: boolean }>([
  ["404", { specialType: "not-found" }],
  ["403", { specialType: "forbidden" }],
  ["401", { specialType: "login", returnToPage: true }],
]);

function accessTarget(status: string): NavigationTarget | undefined {
  const target = ACCESS_TARGETS.get(status);
  if (!target) return undefined;
  return { url: fixedUrl(target.specialType), type: "push", ...(target.returnToPage && { returnToPage: true }) };
}

// The digest reads NEXT_REDIRECT;<push|replace>;<url>;<status>; and the url may hold ";".
function redirectTarget(digest: string): NavigationTarget {
  const parts = digest.split(";");
  const type = parts[1] === "replace" ? "replace" : "push";
  return { url: parts.slice(2, -2).join(";"), type };
}

// Undefined when the error is not one of notFound, forbidden, unauthorized or redirect.
export function navigationTarget(error: unknown): NavigationTarget | undefined {
  const digest = (error as { digest?: unknown } | null)?.digest;
  if (typeof digest !== "string") return undefined;

  if (digest.startsWith(REDIRECT_PREFIX)) return redirectTarget(digest);
  if (digest.startsWith(ACCESS_PREFIX)) return accessTarget(digest.slice(ACCESS_PREFIX.length));
  return undefined;
}
