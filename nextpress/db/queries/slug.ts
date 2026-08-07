import {
  SLUG_INPUT_MAX_LENGTH,
  SLUG_MAX_LENGTH,
} from "NextPress/db/schema/pages";

export class SlugSuffixExhaustedError extends Error {
  constructor(
    readonly base: string,
    readonly suffix: number,
    readonly maxLength: number
  ) {
    super(
      `No room for suffix -${suffix} on "${base}" within ${maxLength} characters`
    );
    this.name = "SlugSuffixExhaustedError";
  }
}

export function slugify(input: string): string {
  return (
    input
      .normalize("NFKD")
      // Drop the combining marks NFKD split off, keeping "é" as "e".
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, SLUG_INPUT_MAX_LENGTH)
      // The slice can land mid-separator.
      .replace(/-+$/g, "")
  );
}

// The base with `-N` appended. It never trims the base: a trimmed base no longer
// matches the `like base-%` search that finds the taken suffixes, so the caller
// would be handed a candidate it cannot see is already used.
export function withSuffix(
  base: string,
  suffix: number,
  maxLength = SLUG_MAX_LENGTH
): string {
  if (suffix < 2) return base;

  const candidate = `${base}-${suffix}`;
  if (candidate.length > maxLength) {
    throw new SlugSuffixExhaustedError(base, suffix, maxLength);
  }

  return candidate;
}

// A search term as a LIKE literal. `%` and `_` are wildcards and a backslash is
// the escape character itself, so all three need escaping -- four call sites
// doing this by hand had already drifted apart.
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (char) => "\\" + char);
}
