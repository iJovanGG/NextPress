"use server";

import { listPagesPaged } from "NextPress/db/queries/pages";
import { pageStatuses, type PageStatus } from "NextPress/db/schema/pages";
import { canCurrentUserListPageType } from "NextPress/guards/pageGuards";
import { toPageTableRows, type PageTableRow } from "./pageList";
import type { TableQuery, TableResult } from "NextPress/cpanel-components/table/types";

function asStatus(value: string | undefined): PageStatus | undefined {
  return pageStatuses.find((status) => status === value);
}

// The table fetches through here rather than receiving every page: the page
// count is unbounded, so filtering and paging belong in the query.

export async function fetchPages(
  pageType: string,
  query: TableQuery
): Promise<TableResult<PageTableRow>> {
  const access = await canCurrentUserListPageType(pageType);
  if (!access) return { rows: [], total: 0 };

  const { entries, total } = await listPagesPaged({
    search: query.filters.search || undefined,
    status: asStatus(query.filters.status),
    // Bound by the screen, not submitted with the filters: a list is a type's.
    scopes: [{ pageType, visibility: access.visibility }],
    sortDirection: query.sortDirection,
    page: query.page,
    perPage: query.perPage,
  });

  return { rows: toPageTableRows(entries), total };
}
