import type { PageStatus } from "NextPress/db/schema/pages";
import type { PageWithAuthor } from "NextPress/db/queries/pages";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { keepsSpecialType, registeredSpecialLabel } from "NextPress/special-pages/specialPageProtection";

// The table's row shape. `content` and its derived `elements` are dropped: no
// column shows them, and the whole tree would cross to the client for nothing.
export interface PageTableRow {
  id: number;
  slug: string;
  // The public path, with no leading slash: the url of the page's route, or the type's
  // prefix plus the slug while it has none. Resolved here because the registry is
  // server state the table cannot read.
  path: string;
  title: string;
  status: PageStatus;
  authorName: string | null;
  authorEmail: string | null;
  updatedAt: string;
  // The label of the page's registered special type, when it has one.
  specialLabel?: string;
  // Set when that type has no registered default: the page cannot be trashed.
  keepsSpecialType?: true;
}

export function toPageTableRows(entries: PageWithAuthor[]): PageTableRow[] {
  return entries.map((page) => {
    const specialLabel = registeredSpecialLabel(page);
    return {
      id: page.id,
      slug: page.slug,
      path: page.urlPath ?? nextpressRegistries.pageTypes.pagePath(page.pageType, page.slug),
      title: page.title,
      status: page.status,
      authorName: page.authorName,
      authorEmail: page.authorEmail,
      // Serialised here rather than crossing to the client as a Date.
      updatedAt: page.updatedAt.toISOString(),
      ...(specialLabel !== undefined && { specialLabel }),
      ...(keepsSpecialType(page) && { keepsSpecialType: true as const }),
    };
  });
}
