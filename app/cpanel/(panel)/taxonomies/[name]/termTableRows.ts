import type { TermListing, TermSortKey } from "NextPress/db/queries/terms";
import type { RegisteredTaxonomy } from "NextPress/registries/types/taxonomies";

export interface TermTableRow {
  id: number;
  title: string;
  slug: string;
  // The public url without the leading slash, for a routable taxonomy only.
  path: string | null;
  // How many "—" go before the title.
  indent: number;
}

// Indents show the tree, so only the tree order with no search gets them: a
// sorted or filtered list is not a tree.
export function toTermTableRows(
  listings: TermListing[],
  sortKey: TermSortKey,
  search: string | undefined,
  taxonomySlug: string | null,
  urlPaths: Map<number, string> = new Map()
): TermTableRow[] {
  const indented = sortKey === "tree" && !search;
  return listings.map((listing) => ({
    id: listing.id,
    title: listing.title,
    slug: listing.slug,
    path: taxonomySlug === null ? null : (urlPaths.get(listing.id) ?? `${taxonomySlug}/${listing.slug}`),
    indent: indented ? listing.depth : 0,
  }));
}

export function asTermSortKey(value: string | undefined): TermSortKey | undefined {
  return value === "tree" || value === "title" || value === "slug" ? value : undefined;
}

export const DEFAULT_TERM_SORT_KEY: TermSortKey = "tree";

export function routableSlug(taxonomy: RegisteredTaxonomy): string | null {
  return taxonomy.routable && taxonomy.slug ? taxonomy.slug : null;
}
