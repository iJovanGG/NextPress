import { and, asc, count, eq, ilike, inArray, ne, sql, type SQL } from "drizzle-orm";
import { db } from "../client";
import { pages, type PageStatus } from "../schema/pages";
import { pageTerms } from "../schema/pageTerms";
import { escapeLike } from "./slug";
import { searchText } from "NextPress/helpers/searchLimits";
import { ServerException } from "NextPress/server-actions/ServerException";

export interface OrderPageEntry {
  pageTermId: number;
  pageId: number;
  title: string;
  pageType: string;
  status: PageStatus;
  sortOrder: string;
}

export interface OrderPagesQuery {
  termId: number;
  pageType?: string;
  // Under MIN_SEARCH_LENGTH characters after trimming, it is ignored.
  title?: string;
  page: number;
  perPage: number;
}

export interface OrderPagesResult {
  entries: OrderPageEntry[];
  total: number;
  // The entry before the first one of the screen. Absent on the first page.
  above?: OrderPageEntry;
}

// The pages of one term in the term's own order, trash left out.
export async function listTermPagesForOrder(query: OrderPagesQuery): Promise<OrderPagesResult> {
  const perPage = Math.max(1, query.perPage);
  const start = (Math.max(1, query.page) - 1) * perPage;

  const title = searchText(query.title);
  const filters = and(
    eq(pageTerms.termId, query.termId),
    ne(pages.status, "trash"),
    query.pageType ? eq(pages.pageType, query.pageType) : undefined,
    title ? ilike(pages.title, `%${escapeLike(title)}%`) : undefined
  );

  const hasAbove = start > 0;
  const found = await db
    .select({
      pageTermId: pageTerms.id,
      pageId: pages.id,
      title: pages.title,
      pageType: pages.pageType,
      status: pages.status,
      sortOrder: pageTerms.sortOrder,
    })
    .from(pageTerms)
    .innerJoin(pages, eq(pages.id, pageTerms.pageId))
    .where(filters)
    .orderBy(asc(pageTerms.sortOrder), asc(pageTerms.pageId))
    .offset(hasAbove ? start - 1 : 0)
    .limit(hasAbove ? perPage + 1 : perPage);

  const [{ total }] = await db
    .select({ total: count() })
    .from(pageTerms)
    .innerJoin(pages, eq(pages.id, pageTerms.pageId))
    .where(filters);

  const above = hasAbove ? found[0] : undefined;
  return { entries: hasAbove ? found.slice(1) : found, total, above };
}

// Moved pages that now follow one page that stays, in their final order. The
// anchor is null at the top of the term.
export interface MoveRun {
  anchorPageTermId: number | null;
  pageTermIds: number[];
}

// One line for each moved page of the run: its anchor, its id, its place in the run and the run's size.
function linesOfRun(run: MoveRun): SQL[] {
  return run.pageTermIds.map(
    (movedId, index) =>
      sql`(${run.anchorPageTermId}::int, ${movedId}::int, ${index + 1}::int, ${run.pageTermIds.length}::int)`
  );
}

// Each run's gap runs from its anchor to the smallest value above it among the
// term's pages that do not move, trash and other page types included. The run
// splits that gap in equal parts, and reads only the values from before the statement.
function moveStatement(termId: number, runs: MoveRun[]): SQL {
  return sql`
    WITH runs(anchor_id, moved_id, i, n) AS (VALUES ${sql.join(runs.flatMap(linesOfRun), sql`, `)}),
    bounds AS (
      SELECT anchors.anchor_id,
             anchor.sort_order AS lo,
             (SELECT min(other.sort_order) FROM page_terms other
               WHERE other.term_id = ${termId}
                 AND other.id NOT IN (SELECT moved_id FROM runs)
                 AND (anchor.sort_order IS NULL OR other.sort_order > anchor.sort_order)) AS hi
      FROM (SELECT DISTINCT anchor_id FROM runs) anchors
      LEFT JOIN page_terms anchor ON anchor.id = anchors.anchor_id
    )
    UPDATE page_terms target
    SET sort_order = trim_scale(CASE
      WHEN bounds.lo IS NULL AND bounds.hi IS NULL THEN runs.i
      WHEN bounds.lo IS NULL THEN bounds.hi - (runs.n + 1 - runs.i)
      WHEN bounds.hi IS NULL THEN bounds.lo + runs.i
      ELSE bounds.lo + (bounds.hi - bounds.lo) * runs.i / (runs.n + 1)
    END)
    FROM runs JOIN bounds ON bounds.anchor_id IS NOT DISTINCT FROM runs.anchor_id
    WHERE target.id = runs.moved_id AND target.term_id = ${termId}`;
}

// Every id must be a page term of this term, or nothing is written.
export async function moveTermPages(termId: number, runs: MoveRun[]): Promise<void> {
  const moved = runs.flatMap((run) => run.pageTermIds);
  if (moved.length === 0) return;

  const anchors = runs.flatMap((run) => (run.anchorPageTermId === null ? [] : [run.anchorPageTermId]));
  if (![...moved, ...anchors].every(Number.isInteger)) throw new ServerException("Invalid page.");
  if (new Set(moved).size !== moved.length) throw new ServerException("A page is moved twice.");
  if (anchors.some((anchor) => moved.includes(anchor))) {
    throw new ServerException("A page that stays cannot also be moved.");
  }

  await db.transaction(async (tx) => {
    const wanted = [...new Set([...moved, ...anchors])];
    const found = await tx
      .select({ id: pageTerms.id })
      .from(pageTerms)
      .where(and(eq(pageTerms.termId, termId), inArray(pageTerms.id, wanted)));
    if (found.length !== wanted.length) throw new ServerException("A page is not in this term.");

    await tx.execute(moveStatement(termId, runs));
  });
}
