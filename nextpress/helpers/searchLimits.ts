// The shortest title or filename search the lists accept: a trigram index cannot serve less.
export const MIN_SEARCH_LENGTH = 3;

// The trimmed text, or undefined when it is shorter than MIN_SEARCH_LENGTH.
export function searchText(raw: string | undefined): string | undefined {
  const text = raw?.trim() ?? "";
  return text.length >= MIN_SEARCH_LENGTH ? text : undefined;
}
