// Pure helpers for the Cloudflare tags. The proxy imports them, so they touch no database.

const tagSeparator = ":";

// On every cached page, so one tag purges all pages and keeps files and images.
export const PAGE_TAG = "page";

// The tag of the home page. It has no path tag, because every page would carry its ancestor `path:/`.
export const HOME_TAG = "homepage";

// Not a tag: the queued action that clears the whole Cloudflare cache. No tag can equal it,
// because a stored tag is always `name:value`.
export const PURGE_EVERYTHING = "purge_everything";

// A request header that the proxy sets when the path has stored tags at the start of the request.
export const CDN_TAGGED_HEADER = "x-nextpress-cdn-tagged";

function decodeSafely(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

// Cloudflare tags are printable ASCII without spaces, so the value is URL-encoded.
export function encodeCdnTag(name: string, value: string): string {
  return `${name}${tagSeparator}${encodeURIComponent(value)}`;
}

// A stored tag is `name:value`, with the raw value.
export function encodeStoredCdnTag(storedTag: string): string {
  const at = storedTag.indexOf(tagSeparator);
  if (at === -1) return encodeURIComponent(storedTag);
  return encodeCdnTag(storedTag.slice(0, at), storedTag.slice(at + 1));
}

function segmentsOf(path: string): string[] {
  return path.split("/").filter((segment) => segment !== "");
}

// The path tag of a base path. A raw or an already encoded path gives the same tag.
export function pathCdnTag(path: string): string {
  const segments = segmentsOf(path).map((segment) => encodeURIComponent(decodeSafely(segment)));
  return `path:/${segments.join("/")}`;
}

// The tag that purges a path and every path below it, or `homepage` for the home page.
export function pathPurgeTag(path: string): string {
  return segmentsOf(path).length === 0 ? HOME_TAG : pathCdnTag(path);
}

// The home page has no path tag: every page would carry its ancestor `path:/`.
export function cacheTagsFor(path: string, storedTags: string[]): string[] {
  const segments = segmentsOf(path);
  const levels = segments.map((_, index) => pathCdnTag(segments.slice(0, index + 1).join("/")));
  const own = segments.length === 0 ? [HOME_TAG] : levels;
  return [PAGE_TAG, ...own, ...storedTags.map(encodeStoredCdnTag)];
}
