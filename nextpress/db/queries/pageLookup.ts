import { and, asc, count, desc, eq, exists, getTableColumns, ilike, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "../client";
import { pages } from "../schema/pages";
import { pageTerms } from "../schema/pageTerms";
import { routes } from "../schema/routes";
import { terms } from "../schema/terms";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { addCdnTag } from "NextPress/cdn/cdnTags";
import { withoutStyleColumn } from "./styleColumn";
import { toPageEntry, type PageEntry } from "./pages";
import { escapeLike } from "./slug";
import { listTermsOfPages, type NpTerm } from "./termLookup";
import { ServerException } from "NextPress/server-actions/ServerException";
import { MIN_SEARCH_LENGTH } from "NextPress/helpers/searchLimits";
import type { PageMeta } from "NextPress/registries/types/pageTypes";

const pageColumns = withoutStyleColumn(getTableColumns(pages));

const listColumns = {
  id: pages.id,
  slug: pages.slug,
  title: pages.title,
  pageType: pages.pageType,
  meta: pages.meta,
  publishedAt: pages.publishedAt,
  urlPath: routes.urlPath,
};

// A literal, not a bound parameter: Postgres matches a partial index on
// status = 'published' only against a literal.
const isPublished = sql`${pages.status} = 'published'`;

function declaredPageTypes(): string[] {
  return nextpressRegistries.pageTypes.declared().map((pageType) => pageType.name);
}

// The terms of a page, keyed by taxonomy name.
type PageTerms = Record<string, NpTerm[]>;

// One taxonomy name or a list of names.
type TaxonomyNames = string | string[];

// Every requested name is a key. Its list is empty when the taxonomy is not declared,
// does not list the page type, or the page has no term in it.
async function attachTerms<Entry extends { id: number; pageType: string }>(
  entries: Entry[],
  include: TaxonomyNames | undefined
): Promise<(Entry & { terms?: PageTerms })[]> {
  if (include === undefined || entries.length === 0) return entries;

  const names = [...new Set(typeof include === "string" ? [include] : include)];
  const declared = names.filter((name) => nextpressRegistries.taxonomies.get(name));
  const found = await listTermsOfPages(
    entries.map((entry) => entry.id),
    declared
  );

  const termsByPage = groupTermsByPage(found);
  return entries.map((entry) => ({
    ...entry,
    terms: termsOfPage(entry.pageType, names, termsByPage.get(entry.id) ?? []),
  }));
}

function groupTermsByPage(found: { pageId: number; term: NpTerm }[]): Map<number, NpTerm[]> {
  const termsByPage = new Map<number, NpTerm[]>();
  for (const { pageId, term } of found) {
    termsByPage.set(pageId, [...(termsByPage.get(pageId) ?? []), term]);
  }
  return termsByPage;
}

function taxonomyListsPageType(name: string, pageType: string): boolean {
  return nextpressRegistries.taxonomies.get(name)?.pageTypes.includes(pageType) ?? false;
}

// One key for each requested name, in the order of `pageTerms`.
function termsOfPage(pageType: string, names: string[], pageTerms: NpTerm[]): PageTerms {
  const termsOfNames: PageTerms = {};
  for (const name of names) {
    termsOfNames[name] = taxonomyListsPageType(name, pageType)
      ? pageTerms.filter((term) => term.taxonomy === name)
      : [];
  }
  return termsOfNames;
}

export type PageEntryWithTerms = PageEntry & { terms?: PageTerms };

// The published page of a declared type, else null. `includeTaxonomyTerms` adds the `terms` prop.
export async function getPageById(
  id: number,
  includeTaxonomyTerms?: TaxonomyNames
): Promise<PageEntryWithTerms | null> {
  const types = declaredPageTypes();
  if (types.length === 0) return null;

  const [page] = await db
    .select(pageColumns)
    .from(pages)
    .where(and(eq(pages.id, id), isPublished, inArray(pages.pageType, types)))
    .limit(1);
  if (!page) return null;

  const [entry] = await attachTerms([toPageEntry(page)], includeTaxonomyTerms);
  return entry;
}

export interface NpPage {
  id: number;
  slug: string;
  title: string;
  pageType: string;
  meta: PageMeta;
  publishedAt: Date | null;
  // The page's canonical route, or null while its route_id is not set.
  urlPath: string | null;
  // Only when the call passed `includeTaxonomyTerms`.
  terms?: PageTerms;
}

export interface OffsetPagination {
  page?: number;
  perPage?: number;
  includeTaxonomyTerms?: TaxonomyNames;
}

// A list in publish order, and one term's list in the term's own order, each
// have a cursor shape. Pass back the `nextCursor` of the previous result.
export interface DateCursor {
  publishedAt: Date;
  id: number;
}

export interface TermOrderCursor {
  sortOrder: string;
  id: number;
}

export type PageCursor = DateCursor | TermOrderCursor;

// `after` is required, so its key (even as undefined) selects this form.
export interface KeysetPagination {
  perPage?: number;
  after: PageCursor | undefined;
  includeTaxonomyTerms?: TaxonomyNames;
}

export interface OffsetResult {
  entries: NpPage[];
  total: number;
}

export interface KeysetResult {
  entries: NpPage[];
  hasMore: boolean;
  // Present when `hasMore` is true.
  nextCursor?: PageCursor;
}

function isDateCursor(cursor: PageCursor): cursor is DateCursor {
  return "publishedAt" in cursor;
}

function isTermOrderCursor(cursor: PageCursor): cursor is TermOrderCursor {
  return "sortOrder" in cursor;
}

function wrongCursor(): ServerException {
  return new ServerException("This cursor does not belong to this list.");
}

const DEFAULT_PER_PAGE = 20;
const MAX_PER_PAGE = 100;

function clampPerPage(perPage = DEFAULT_PER_PAGE): number {
  return Math.min(MAX_PER_PAGE, Math.max(1, perPage));
}

function isKeyset(conf: OffsetPagination | KeysetPagination): conf is KeysetPagination {
  return "after" in conf;
}

function typeNames(pageTypes: string | string[]): string[] {
  return Array.isArray(pageTypes) ? pageTypes : [pageTypes];
}

function emptyResult(conf: OffsetPagination | KeysetPagination): OffsetResult | KeysetResult {
  return isKeyset(conf) ? { entries: [], hasMore: false } : { entries: [], total: 0 };
}

const newestFirst = [desc(pages.publishedAt), desc(pages.id)];

async function offsetPage(where: SQL | undefined, conf: OffsetPagination): Promise<OffsetResult> {
  const perPage = clampPerPage(conf.perPage);
  const page = Math.max(1, conf.page ?? 1);

  const found = await db
    .select(listColumns)
    .from(pages)
    .leftJoin(routes, eq(routes.id, pages.routeId))
    .where(where)
    .orderBy(...newestFirst)
    .limit(perPage)
    .offset((page - 1) * perPage);

  const [counted] = await db.select({ value: count() }).from(pages).where(where);
  return { entries: found, total: counted?.value ?? 0 };
}

// Reads one row more than asked, which is the only way to know there is more.
async function keysetPage(where: SQL | undefined, conf: KeysetPagination): Promise<KeysetResult> {
  const perPage = clampPerPage(conf.perPage);
  if (conf.after && !isDateCursor(conf.after)) throw wrongCursor();

  // An ISO string, because a Date does not bind inside a raw sql template.
  const olderThanCursor =
    conf.after &&
    sql`(${pages.publishedAt}, ${pages.id}) < (${conf.after.publishedAt.toISOString()}::timestamptz, ${conf.after.id})`;

  const found = await db
    .select(listColumns)
    .from(pages)
    .leftJoin(routes, eq(routes.id, pages.routeId))
    .where(and(where, olderThanCursor))
    .orderBy(...newestFirst)
    .limit(perPage + 1);

  const entries = found.slice(0, perPage);
  const hasMore = found.length > perPage;
  const last = entries.at(-1);
  const nextCursor: DateCursor | undefined =
    hasMore && last?.publishedAt ? { publishedAt: last.publishedAt, id: last.id } : undefined;
  return { entries, hasMore, ...(nextCursor && { nextCursor }) };
}

// The published pages of declared types that also match `filter`. Undefined
// when no page type is declared, since nothing can match.
function publishedPagesFilter(filter: SQL | undefined): SQL | undefined {
  const types = declaredPageTypes();
  if (types.length === 0) return undefined;

  return and(isPublished, inArray(pages.pageType, types), filter);
}

// Published pages of declared types that also match `filter`, newest first.
function listPublishedPages(filter: SQL | undefined, conf: OffsetPagination): Promise<OffsetResult>;
function listPublishedPages(filter: SQL | undefined, conf: KeysetPagination): Promise<KeysetResult>;
function listPublishedPages(
  filter: SQL | undefined,
  conf: OffsetPagination | KeysetPagination
): Promise<OffsetResult | KeysetResult>;
async function listPublishedPages(
  filter: SQL | undefined,
  conf: OffsetPagination | KeysetPagination
): Promise<OffsetResult | KeysetResult> {
  const where = publishedPagesFilter(filter);
  if (!where) return emptyResult(conf);

  const result = await (isKeyset(conf) ? keysetPage(where, conf) : offsetPage(where, conf));
  return { ...result, entries: await attachTerms(result.entries, conf.includeTaxonomyTerms) };
}

// One name or a list. Names that are not declared match nothing.
export function getPagesByPageType(pageTypes: string | string[], conf: KeysetPagination): Promise<KeysetResult>;
export function getPagesByPageType(pageTypes: string | string[], conf?: OffsetPagination): Promise<OffsetResult>;
export async function getPagesByPageType(
  pageTypes: string | string[],
  conf: OffsetPagination | KeysetPagination = {}
): Promise<OffsetResult | KeysetResult> {
  const names = typeNames(pageTypes);
  for (const name of names) addCdnTag("pageList", name);
  if (names.length === 0) return emptyResult(conf);

  return listPublishedPages(inArray(pages.pageType, names), conf);
}

// The text matches anywhere in the title, whatever its letter case. Without
// `pageTypes`, every declared type is searched.
export function searchPagesByTitle(
  title: string,
  pageTypes: string | string[] | undefined,
  conf: KeysetPagination
): Promise<KeysetResult>;
export function searchPagesByTitle(
  title: string,
  pageTypes?: string | string[],
  conf?: OffsetPagination
): Promise<OffsetResult>;
export async function searchPagesByTitle(
  title: string,
  pageTypes?: string | string[],
  conf: OffsetPagination | KeysetPagination = {}
): Promise<OffsetResult | KeysetResult> {
  const text = title.trim();
  if (text.length < MIN_SEARCH_LENGTH) {
    throw new ServerException(`The search text needs at least ${MIN_SEARCH_LENGTH} characters.`);
  }

  const names = pageTypes === undefined ? undefined : typeNames(pageTypes);
  if (names?.length === 0) return emptyResult(conf);

  const matchesTitle = ilike(pages.title, `%${escapeLike(text)}%`);
  const inTypes = names && inArray(pages.pageType, names);
  return listPublishedPages(and(matchesTitle, inTypes), conf);
}

// Pages that have a page_terms row matching `termFilter`. `exists`, not a join,
// so a page with two matched terms is one row without a distinct.
function hasTerm(termFilter: SQL | undefined): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(pageTerms)
      .where(and(eq(pageTerms.pageId, pages.id), termFilter))
  );
}

const termColumns = { ...listColumns, sortOrder: pageTerms.sortOrder };

// The pages of one term, in the term's own order: the sort order, then the page id.
function termPages(termId: number, where: SQL | undefined) {
  return db
    .select(termColumns)
    .from(pageTerms)
    .innerJoin(pages, eq(pages.id, pageTerms.pageId))
    .leftJoin(routes, eq(routes.id, pages.routeId))
    .where(and(eq(pageTerms.termId, termId), where))
    .orderBy(asc(pageTerms.sortOrder), asc(pageTerms.pageId));
}

// A page of the list with its place in the term. The place feeds the cursor only.
interface TermPageEntry extends NpPage {
  sortOrder: string;
}

function toNpPage(entry: TermPageEntry): NpPage {
  return {
    id: entry.id,
    slug: entry.slug,
    title: entry.title,
    pageType: entry.pageType,
    meta: entry.meta,
    publishedAt: entry.publishedAt,
    urlPath: entry.urlPath,
  };
}

async function termOffsetPage(termId: number, where: SQL, conf: OffsetPagination): Promise<OffsetResult> {
  const perPage = clampPerPage(conf.perPage);
  const page = Math.max(1, conf.page ?? 1);

  const found = await termPages(termId, where)
    .limit(perPage)
    .offset((page - 1) * perPage);

  const [counted] = await db
    .select({ value: count() })
    .from(pages)
    .where(and(where, hasTerm(eq(pageTerms.termId, termId))));
  return { entries: found.map(toNpPage), total: counted?.value ?? 0 };
}

async function termKeysetPage(termId: number, where: SQL, conf: KeysetPagination): Promise<KeysetResult> {
  const perPage = clampPerPage(conf.perPage);
  if (conf.after && !isTermOrderCursor(conf.after)) throw wrongCursor();

  const laterThanCursor =
    conf.after &&
    sql`(${pageTerms.sortOrder}, ${pageTerms.pageId}) > (${conf.after.sortOrder}::numeric, ${conf.after.id})`;

  const found = await termPages(termId, and(where, laterThanCursor)).limit(perPage + 1);

  const shown = found.slice(0, perPage);
  const hasMore = found.length > perPage;
  const last = shown.at(-1);
  const nextCursor: TermOrderCursor | undefined =
    hasMore && last ? { sortOrder: last.sortOrder, id: last.id } : undefined;
  return { entries: shown.map(toNpPage), hasMore, ...(nextCursor && { nextCursor }) };
}

// The published pages of one term that also match `filter`, in the term's order.
async function listTermPages(
  termId: number,
  filter: SQL | undefined,
  conf: OffsetPagination | KeysetPagination
): Promise<OffsetResult | KeysetResult> {
  const where = publishedPagesFilter(filter);
  if (!where) return emptyResult(conf);

  const result = await (isKeyset(conf)
    ? termKeysetPage(termId, where, conf)
    : termOffsetPage(termId, where, conf));
  return { ...result, entries: await attachTerms(result.entries, conf.includeTaxonomyTerms) };
}

// One term lists newest first, or in the term's own order when `sortByPageTermOrder` is true;
// `includeDescendants` adds the terms below, always newest first. A missing or undeclared term has none.
export function getPagesForTerm(
  termId: number,
  includeDescendants: boolean | undefined,
  conf: KeysetPagination,
  sortByPageTermOrder?: boolean
): Promise<KeysetResult>;
export function getPagesForTerm(
  termId: number,
  includeDescendants?: boolean,
  conf?: OffsetPagination,
  sortByPageTermOrder?: boolean
): Promise<OffsetResult>;
export async function getPagesForTerm(
  termId: number,
  includeDescendants = false,
  conf: OffsetPagination | KeysetPagination = {},
  sortByPageTermOrder = false
): Promise<OffsetResult | KeysetResult> {
  const [term] = await db
    .select({ taxonomy: terms.taxonomy, treePath: terms.treePath })
    .from(terms)
    .where(eq(terms.id, termId))
    .limit(1);
  const taxonomy = term && nextpressRegistries.taxonomies.get(term.taxonomy);
  if (!term || !taxonomy) return emptyResult(conf);

  for (const name of taxonomy.pageTypes) addCdnTag("pageList", name);
  const inTaxonomyTypes = inArray(pages.pageType, taxonomy.pageTypes);
  if (!includeDescendants && sortByPageTermOrder) return listTermPages(termId, inTaxonomyTypes, conf);

  const termFilter = includeDescendants
    ? inArray(
        pageTerms.termId,
        db.select({ id: terms.id }).from(terms).where(sql`${terms.treePath} <@ ${term.treePath}::ltree`)
      )
    : eq(pageTerms.termId, termId);
  return listPublishedPages(and(hasTerm(termFilter), inTaxonomyTypes), conf);
}

// The pages with at least one term of the taxonomy.
export function getPagesForTaxonomy(name: string, conf: KeysetPagination): Promise<KeysetResult>;
export function getPagesForTaxonomy(name: string, conf?: OffsetPagination): Promise<OffsetResult>;
export async function getPagesForTaxonomy(
  name: string,
  conf: OffsetPagination | KeysetPagination = {}
): Promise<OffsetResult | KeysetResult> {
  const taxonomy = nextpressRegistries.taxonomies.get(name);
  if (!taxonomy) return emptyResult(conf);

  for (const name of taxonomy.pageTypes) addCdnTag("pageList", name);
  const inTaxonomy = inArray(
    pageTerms.termId,
    db.select({ id: terms.id }).from(terms).where(eq(terms.taxonomy, name))
  );
  return listPublishedPages(and(hasTerm(inTaxonomy), inArray(pages.pageType, taxonomy.pageTypes)), conf);
}
