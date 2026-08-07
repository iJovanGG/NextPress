import { and, asc, count, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "../client";
import { pageTerms } from "../schema/pageTerms";
import { ServerException } from "NextPress/server-actions/ServerException";
import { routes } from "../schema/routes";
import { terms } from "../schema/terms";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface NpTerm {
  id: number;
  taxonomy: string;
  parentId: number | null;
  title: string;
  slug: string;
  termOptions: Record<string, unknown>;
  // The term's canonical route, or null while its route_id is not set.
  urlPath: string | null;
}

const npTermColumns = {
  id: terms.id,
  taxonomy: terms.taxonomy,
  parentId: terms.parentId,
  title: terms.title,
  slug: terms.slug,
  termOptions: terms.termOptions,
  urlPath: routes.urlPath,
};

export interface TermOffsetPagination {
  page?: number;
  perPage?: number;
}

// The `nextCursor` of the previous result. `NpTerm` has no tree path, so a caller never builds one.
export interface TermTreeCursor {
  treePath: string;
  id: number;
}

// `after` is required, so its key (even as undefined) selects this form.
export interface TermKeysetPagination {
  perPage?: number;
  after: TermTreeCursor | undefined;
}

export interface TermOffsetResult {
  entries: NpTerm[];
  total: number;
}

export interface TermKeysetResult {
  entries: NpTerm[];
  hasMore: boolean;
  // Present when `hasMore` is true.
  nextCursor?: TermTreeCursor;
}

const DEFAULT_PER_PAGE = 20;
const MAX_PER_PAGE = 100;

function clampPerPage(perPage = DEFAULT_PER_PAGE): number {
  return Math.min(MAX_PER_PAGE, Math.max(1, perPage));
}

function isKeyset(conf: TermOffsetPagination | TermKeysetPagination): conf is TermKeysetPagination {
  return "after" in conf;
}

function emptyResult(conf: TermOffsetPagination | TermKeysetPagination): TermOffsetResult | TermKeysetResult {
  return isKeyset(conf) ? { entries: [], hasMore: false } : { entries: [], total: 0 };
}

// A term of the list with its tree path. The path feeds the cursor only.
type TermListEntry = NpTerm & { treePath: string };

function toNpTerm(entry: TermListEntry): NpTerm {
  return {
    id: entry.id,
    taxonomy: entry.taxonomy,
    parentId: entry.parentId,
    title: entry.title,
    slug: entry.slug,
    termOptions: entry.termOptions,
    urlPath: entry.urlPath,
  };
}

const listColumns = { ...npTermColumns, treePath: terms.treePath };

function termList(where: SQL) {
  return db
    .select(listColumns)
    .from(terms)
    .leftJoin(routes, eq(routes.id, terms.routeId))
    .where(where)
    .orderBy(asc(terms.treePath), asc(terms.id));
}

async function termOffsetPage(where: SQL, conf: TermOffsetPagination): Promise<TermOffsetResult> {
  const perPage = clampPerPage(conf.perPage);
  const page = Math.max(1, conf.page ?? 1);

  const found = await termList(where)
    .limit(perPage)
    .offset((page - 1) * perPage);

  const [counted] = await db.select({ value: count() }).from(terms).where(where);
  return { entries: found.map(toNpTerm), total: counted?.value ?? 0 };
}

async function termKeysetPage(where: SQL, conf: TermKeysetPagination): Promise<TermKeysetResult> {
  const perPage = clampPerPage(conf.perPage);
  if (conf.after && !("treePath" in conf.after)) {
    throw new ServerException("This cursor does not belong to this list.");
  }

  const laterThanCursor =
    conf.after && sql`(${terms.treePath}, ${terms.id}) > (${conf.after.treePath}::ltree, ${conf.after.id})`;

  const found = await termList(and(where, laterThanCursor)!).limit(perPage + 1);

  const shown = found.slice(0, perPage);
  const hasMore = found.length > perPage;
  const last = shown.at(-1);
  const nextCursor: TermTreeCursor | undefined = hasMore && last ? { treePath: last.treePath, id: last.id } : undefined;
  return { entries: shown.map(toNpTerm), hasMore, ...(nextCursor && { nextCursor }) };
}

function listTerms(
  where: SQL,
  conf: TermOffsetPagination | TermKeysetPagination
): Promise<TermOffsetResult | TermKeysetResult> {
  return isKeyset(conf) ? termKeysetPage(where, conf) : termOffsetPage(where, conf);
}

// The direct children of a term, in tree order. A missing term, or one of an
// undeclared taxonomy, has none.
export function getChildTerms(termId: number, conf: TermKeysetPagination): Promise<TermKeysetResult>;
export function getChildTerms(termId: number, conf?: TermOffsetPagination): Promise<TermOffsetResult>;
export async function getChildTerms(
  termId: number,
  conf: TermOffsetPagination | TermKeysetPagination = {}
): Promise<TermOffsetResult | TermKeysetResult> {
  const [parent] = await db
    .select({ taxonomy: terms.taxonomy })
    .from(terms)
    .where(eq(terms.id, termId))
    .limit(1);
  if (!parent || !nextpressRegistries.taxonomies.get(parent.taxonomy)) return emptyResult(conf);

  return listTerms(eq(terms.parentId, termId), conf);
}

// All terms of a taxonomy in one flat list, in tree order. An undeclared taxonomy has none.
export function getTaxonomyTerms(name: string, conf: TermKeysetPagination): Promise<TermKeysetResult>;
export function getTaxonomyTerms(name: string, conf?: TermOffsetPagination): Promise<TermOffsetResult>;
export async function getTaxonomyTerms(
  name: string,
  conf: TermOffsetPagination | TermKeysetPagination = {}
): Promise<TermOffsetResult | TermKeysetResult> {
  if (!nextpressRegistries.taxonomies.get(name)) return emptyResult(conf);

  return listTerms(eq(terms.taxonomy, name), conf);
}

// The terms of all given pages that belong to `taxonomies`, in tree order, in one query.
// The registry checks are the caller's.
export async function listTermsOfPages(
  pageIds: number[],
  taxonomies: string[]
): Promise<{ pageId: number; term: NpTerm }[]> {
  if (pageIds.length === 0 || taxonomies.length === 0) return [];

  const found = await db
    .select({ pageId: pageTerms.pageId, ...listColumns })
    .from(pageTerms)
    .innerJoin(terms, eq(terms.id, pageTerms.termId))
    .leftJoin(routes, eq(routes.id, terms.routeId))
    .where(and(inArray(pageTerms.pageId, pageIds), inArray(terms.taxonomy, taxonomies)))
    .orderBy(asc(terms.treePath), asc(terms.id));

  return found.map((entry) => ({ pageId: entry.pageId, term: toNpTerm(entry) }));
}

// A missing term, or one of an undeclared taxonomy, gives null.
export async function getTerm(termId: number): Promise<NpTerm | null> {
  const [term] = await db
    .select(npTermColumns)
    .from(terms)
    .leftJoin(routes, eq(routes.id, terms.routeId))
    .where(eq(terms.id, termId))
    .limit(1);

  if (!term || !nextpressRegistries.taxonomies.get(term.taxonomy)) return null;
  return term;
}
