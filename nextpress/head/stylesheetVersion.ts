// Before a #fragment, so the query stays a query.
export function withVersion(url: string, hash: string): string {
  const fragmentAt = url.indexOf("#");
  const base = fragmentAt === -1 ? url : url.slice(0, fragmentAt);
  const fragment = fragmentAt === -1 ? "" : url.slice(fragmentAt);
  const separator = base.includes("?") ? "&" : "?";

  return `${base}${separator}v=${hash}${fragment}`;
}
