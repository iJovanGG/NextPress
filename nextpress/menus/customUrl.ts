// An allow-list, since the url lands in an href: "javascript:" must never pass.
// "//host" is refused: it leaves the site while it looks like a path.
const ALLOWED = /^(https?:\/\/|mailto:|tel:|#|\/(?!\/))/i;

export function customUrlError(url: string): string | null {
  const trimmed = url.trim();
  if (trimmed === "") return "Every custom link needs a URL.";
  if (!ALLOWED.test(trimmed)) {
    return "A URL must start with http://, https://, mailto:, tel:, / or #.";
  }
  return null;
}
