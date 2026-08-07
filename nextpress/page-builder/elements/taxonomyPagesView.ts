import type { PublicPickedMedia } from "NextPress/media/pickedMedia";

// Apart from the loader: the element runs in the browser too, so this file imports nothing of the server.
export interface PageCard {
  id: number;
  title: string;
  urlPath: string | null;
  // ISO date, null while the page has no publish date.
  publishedAt: string | null;
  image?: PublicPickedMedia;
}

export interface TaxonomyPagesData {
  cards: PageCard[];
  page: number;
  lastPage: number;
  // The archive's own path, which every pager link points at.
  basePath: string;
  // The request's query parameters, without `page`.
  query: Record<string, string | string[]>;
}

export type PagerEntry =
  | { kind: "previous"; page: number }
  | { kind: "next"; page: number }
  | { kind: "page"; page: number; current: boolean }
  | { kind: "gap" };

const WINDOW = 2;

// The first page, the last page and the current page ±2, with a gap where
// pages are skipped. Previous and next are left out at the ends.
export function pagerEntries(current: number, lastPage: number): PagerEntry[] {
  if (lastPage <= 1) return [];

  const shown = new Set([1, lastPage]);
  for (let page = current - WINDOW; page <= current + WINDOW; page += 1) {
    if (page >= 1 && page <= lastPage) shown.add(page);
  }

  const entries: PagerEntry[] = [];
  if (current > 1) entries.push({ kind: "previous", page: current - 1 });

  let previous = 0;
  for (const page of [...shown].sort((a, b) => a - b)) {
    if (page - previous > 1) entries.push({ kind: "gap" });
    entries.push({ kind: "page", page, current: page === current });
    previous = page;
  }

  if (current < lastPage) entries.push({ kind: "next", page: current + 1 });
  return entries;
}

// The link to a page keeps the other query parameters. Page 1 drops `page`.
export function pageHref(basePath: string, query: Record<string, string | string[]>, page: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, item);
  }
  if (page > 1) params.set("page", String(page));

  const text = params.toString();
  return text ? `${basePath}?${text}` : basePath;
}

