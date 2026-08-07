import type {
  AdminMenuPage,
  AdminMenuSubPage,
} from "NextPress/admin-menu/types/adminMenu";
import type {
  PageMatch,
  RoutablePage,
} from "NextPress/admin-addon-pages/types/adminPages";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";

// Routing only -- adminMenuRegistry owns placement, and an orphaned subPage is
// still routable. Every page is served at /cpanel/adminpage/<addon>/<path>, so
// its key, "blog/list/edit/[id]", is also its URL pattern.

// Manifest-declared, so untrusted: lowercase segments, Next-style [param]
// brackets, no traversal, no leading or trailing slash.
const VALID_PATH = /^[a-z0-9][a-z0-9/\-[\]]*$/;

export function isValidPagePath(path: string): boolean {
  if (!VALID_PATH.test(path)) return false;
  if (path.endsWith("/") || path.includes("//")) return false;

  return path.split("/").every((segment) => {
    if (segment === "") return false;
    const open = segment.startsWith("[");
    const close = segment.endsWith("]");
    // A bracket on one end only, or brackets around nothing, is malformed.
    if (open !== close) return false;
    if (open && segment.length <= 2) return false;
    // Brackets are only allowed as a whole segment.
    return segment.slice(1, -1).includes("[") === false;
  });
}

export function adminPageKey(addonName: string, path: string): string {
  return `${addonName}/${path}`;
}

function paramName(segment: string): string | undefined {
  return segment.startsWith("[") && segment.endsWith("]")
    ? segment.slice(1, -1)
    : undefined;
}

// "blog/edit/[id]" and "blog/edit/[slug]" would be one route under two names.
function shapeOf(key: string): string {
  return key.replace(/\[[^\]]+\]/g, "[]");
}

interface Entry {
  page: RoutablePage;
  segments: string[];
}

// The params a [param] key captures from a URL, or undefined when it does not
// fit. An empty segment never binds a parameter.
function capture(segments: string[], url: string[]): Record<string, string> | undefined {
  if (segments.length !== url.length) return undefined;

  const params: Record<string, string> = {};
  for (let i = 0; i < segments.length; i++) {
    const name = paramName(segments[i]);
    if (name === undefined) {
      if (segments[i] !== url[i]) return undefined;
    } else {
      if (url[i] === "") return undefined;
      params[name] = url[i];
    }
  }
  return params;
}

// Of two [param] keys that both fit, the one with a literal at the first
// position where they differ wins: "edit/new/[x]" beats "edit/[id]/[x]".
function moreLiteral(a: string[], b: string[]): boolean {
  for (let i = 0; i < a.length; i++) {
    const aLiteral = paramName(a[i]) === undefined;
    const bLiteral = paramName(b[i]) === undefined;
    if (aLiteral !== bLiteral) return aLiteral;
  }
  return false;
}

function declaredPages(addon: ActivatedAddon): (AdminMenuPage | AdminMenuSubPage)[] {
  return [...(addon.manifest.adminMenuPages ?? []), ...(addon.manifest.adminMenuSubPages ?? [])];
}

export class AdminPageRegistry implements AddonRegistry {
  private pages = new AddonKeyedMap<Entry>();

  // In-manifest problems first, then keys and shapes another owner holds.
  findConflicts(addon: ActivatedAddon): string[] {
    const conflicts: string[] = [];
    const seenPaths = new Set<string>();
    const seenShapes = new Map<string, string>();

    const heldShapes = new Map(
      this.pages
        .values()
        .filter((entry) => entry.page.owner !== addon.key)
        .map((entry) => [shapeOf(entry.page.key), entry.page])
    );

    for (const page of declaredPages(addon)) {
      if (typeof page?.path !== "string" || !isValidPagePath(page.path)) {
        conflicts.push(`invalid page path: ${String(page?.path)}`);
        continue;
      }
      if (seenPaths.has(page.path)) {
        conflicts.push(`duplicate page path: ${page.path}`);
        continue;
      }
      seenPaths.add(page.path);

      const key = adminPageKey(addon.name, page.path);
      const shape = shapeOf(key);
      const sibling = seenShapes.get(shape);
      if (sibling) {
        conflicts.push(`conflicting parameter names: ${sibling} and ${page.path}`);
        continue;
      }
      seenShapes.set(shape, page.path);

      const held = heldShapes.get(shape);
      if (held) conflicts.push(`admin page "${key}" is already registered by "${held.owner}"`);
    }

    return conflicts;
  }

  // Expects declarations findConflicts accepted.
  register(addon: ActivatedAddon): void {
    for (const page of declaredPages(addon)) {
      const key = adminPageKey(addon.name, page.path);
      this.pages.set(addon.key, key, {
        page: {
          key,
          path: page.path,
          addonName: addon.name,
          owner: addon.key,
          title: page.title,
          capability: page.capability,
          clientRenderFile: page.clientRenderFile,
          serverRenderFile: page.serverRenderFile,
          stylesheet: page.stylesheet,
          serverOnly: page.serverOnly,
        },
        segments: key.split("/"),
      });
    }
  }

  unregisterAddon(addonKey: string): void {
    this.pages.deleteAddon(addonKey);
  }

  // The URL's segments after /cpanel/adminpage/. A literal key is looked up
  // directly; only a miss is matched against the [param] keys.
  match(url: string[]): PageMatch | undefined {
    const exact = this.pages.get(url.join("/"));
    if (exact && !exact.page.key.includes("[")) return { page: exact.page, params: {} };

    let best: { entry: Entry; params: Record<string, string> } | undefined;
    for (const entry of this.pages.values()) {
      if (!entry.page.key.includes("[")) continue;
      const params = capture(entry.segments, url);
      if (params && (!best || moreLiteral(entry.segments, best.entry.segments))) {
        best = { entry, params };
      }
    }
    return best && { page: best.entry.page, params: best.params };
  }
}
