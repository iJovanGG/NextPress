import { readdirSync, type Dirent } from "node:fs";
import path from "node:path";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";

// Next.js serves its build output here before any route sees the request.
const NEXT_SEGMENTS = ["_next"];

let cachedServedSegments: string[] | undefined;

// Empty when the folder does not exist.
function folderEntries(dir: string): Dirent[] {
  try {
    return readdirSync(/*turbopackIgnore: true*/ dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

// The fixed first segments of app/. A route group adds no segment, so its folders sit at the root.
function appSegments(dir: string): string[] {
  return folderEntries(dir)
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const name = entry.name;
      if (name.startsWith("(") && !name.startsWith("(.")) return appSegments(path.join(dir, name));
      if (/^[[(_@]/.test(name)) return [];
      return [name];
    });
}

// The root segments that Next.js, app/ and public/ serve. Read once, because they change only with a deploy.
function servedSegments(): string[] {
  cachedServedSegments ??= [
    ...NEXT_SEGMENTS,
    ...appSegments(path.join(process.cwd(), "app")),
    ...folderEntries(path.join(process.cwd(), "public")).map((entry) => entry.name),
  ];
  return cachedServedSegments;
}

// The root segments that a page type or a taxonomy cannot use as its slug: Next.js,
// app/ or public/ serves them, or a special type holds them as its static route.
export function forbiddenSlugs(staticRouteSlugs: string[]): Set<string> {
  return new Set([...servedSegments(), ...staticRouteSlugs]);
}

// Only a core page sits at the root. A page of another type sits under its type's prefix.
export function forbiddenPageSlugs(staticRouteSlugs: string[], pageType: string): Set<string> {
  return pageType === CORE_PAGE_TYPE ? forbiddenSlugs(staticRouteSlugs) : new Set();
}
