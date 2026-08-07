import { and, asc, count, desc, eq, getTableColumns, ilike, like, ne, or, sql } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import { pages, type Page, type PageStatus } from "../schema/pages";
import { user } from "../schema/auth";
import { collectElementIds, type RegionContent } from "NextPress/documents/regions";
import type { PageMeta } from "NextPress/registries/types/pageTypes";
import type { StyleMap } from "NextPress/documents/styleMap";
import { escapeLike, withSuffix } from "./slug";
import { forbiddenPageSlugs } from "NextPress/helpers/forbiddenSlugs";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { withoutStyleColumn } from "./styleColumn";
import { pageCanonicalUrls } from "./routes";
import { searchText } from "NextPress/helpers/searchLimits";

// Every column but the style map, which only the builder reads.
const pageColumns = withoutStyleColumn(getTableColumns(pages));

// A literal, not a bound parameter: Postgres matches the partial slug index only against a literal.
const notTrashed = sql`${pages.status} <> 'trash'`;

export interface PageEntry {
  id: number;
  slug: string;
  title: string;
  status: PageStatus;
  pageType: string;
  authorId: string;
  content: RegionContent;
  elements: string[];
  meta: PageMeta;
  // Present only on a page that holds a special type.
  specialType?: string;
  // Null until the page is first published.
  publishedAt: Date | null;
  createdAt: Date;
}

export interface PageBody {
  content: RegionContent;
}

export function toPageEntry(page: Page): PageEntry {
  return {
    id: page.id,
    slug: page.slug,
    title: page.title,
    status: page.status,
    pageType: page.pageType,
    authorId: page.authorId,
    content: page.content,
    elements: page.elements,
    meta: page.meta,
    ...(page.specialType !== null && { specialType: page.specialType }),
    publishedAt: page.publishedAt,
    createdAt: page.createdAt,
  };
}

export async function findPageById(
  id: number,
  executor: DbExecutor = db
): Promise<PageEntry | undefined> {
  const [page] = await executor.select(pageColumns).from(pages).where(eq(pages.id, id)).limit(1);
  return page ? toPageEntry(page) : undefined;
}

// The published page that holds the special type, if there is one.
export async function findPublishedPageBySpecialType(name: string): Promise<PageEntry | undefined> {
  const [page] = await db
    .select(pageColumns)
    .from(pages)
    .where(and(eq(pages.specialType, name), eq(pages.status, "published")))
    .limit(1);
  return page ? toPageEntry(page) : undefined;
}

// The page's style map, for the builder. Undefined when there is no such page.
export async function findPageStyleSettings(id: number): Promise<StyleMap | undefined> {
  const [row] = await db
    .select({ styleSettings: pages.styleSettings })
    .from(pages)
    .where(eq(pages.id, id))
    .limit(1);
  return row?.styleSettings;
}

// Scoped by type: a slug is only unique within one, since the type's own slug
// prefixes the URL.
export async function findPageBySlug(
  slug: string,
  pageType: string
): Promise<PageBody | undefined> {
  const [page] = await db
    .select({ content: pages.content })
    .from(pages)
    .where(and(eq(pages.slug, slug), eq(pages.pageType, pageType), notTrashed))
    .limit(1);

  return page ? { content: page.content } : undefined;
}

export async function listPages(): Promise<PageEntry[]> {
  const found = await db.select(pageColumns).from(pages).orderBy(asc(pages.slug));
  return found.map(toPageEntry);
}

export async function createPage(input: {
  slug: string;
  content: RegionContent;
  authorId: string;
  pageType: string;
  title?: string;
  status?: PageStatus;
  meta?: PageMeta;
  styleSettings?: StyleMap;
}, executor: DbExecutor = db): Promise<PageEntry> {
  const now = new Date();

  const [saved] = await executor
    .insert(pages)
    .values({
      slug: input.slug,
      content: input.content,
      // Derived at the write path so `elements` cannot drift from `content`.
      elements: collectElementIds(input.content),
      title: input.title ?? "",
      status: input.status ?? "draft",
      authorId: input.authorId,
      pageType: input.pageType,
      ...(input.status === "published" ? { publishedAt: now } : {}),
      ...(input.meta !== undefined ? { meta: input.meta } : {}),
      ...(input.styleSettings !== undefined ? { styleSettings: input.styleSettings } : {}),
      createdAt: now,
      updatedAt: now,
    })
    .returning(pageColumns);

  return toPageEntry(saved);
}

// No `authorId`: it is fixed at creation, and the type refuses the write
// rather than a comment asking callers not to make it.
export async function updatePageById(
  id: number,
  input: {
    content?: RegionContent;
    slug?: string;
    title?: string;
    status?: PageStatus;
    meta?: PageMeta;
    styleSettings?: StyleMap;
    // Written with `status` by the trash path and never alone. Still no
    // `authorId`: that one stays refused.
    deletedAt?: Date | null;
  },
  executor: DbExecutor = db
): Promise<PageEntry | undefined> {
  const now = new Date();

  const [saved] = await executor
    .update(pages)
    .set({
      updatedAt: now,
      ...(input.content !== undefined
        ? { content: input.content, elements: collectElementIds(input.content) }
        : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.status === "published"
        ? { publishedAt: sql`coalesce(${pages.publishedAt}, now())` }
        : {}),
      ...(input.meta !== undefined ? { meta: input.meta } : {}),
      ...(input.styleSettings !== undefined ? { styleSettings: input.styleSettings } : {}),
      ...(input.deletedAt !== undefined ? { deletedAt: input.deletedAt } : {}),
    })
    .where(eq(pages.id, id))
    .returning(pageColumns);

  return saved ? toPageEntry(saved) : undefined;
}

// Returns `desired` if free within the type, else the lowest free suffix (-2, -3, ...).
// Trashed pages and `excludeId` never collide; a special page's reserved core slug does.
export async function uniqueSlug(
  desired: string,
  pageType: string,
  excludeId?: number,
  executor: DbExecutor = db
): Promise<string> {
  const base = desired;
  const escaped = escapeLike(base);

  const rows = await executor
    .select({ id: pages.id, slug: pages.slug })
    .from(pages)
    .where(
      and(
        eq(pages.pageType, pageType),
        notTrashed,
        or(eq(pages.slug, base), like(pages.slug, `${escaped}-%`))
      )
    );

  const taken = new Set(
    rows.filter((row) => row.id !== excludeId).map((row) => row.slug)
  );

  const forbidden = forbiddenPageSlugs(nextpressRegistries.specialPages.staticRouteSlugs(), pageType);
  const unavailable = (slug: string) => taken.has(slug) || forbidden.has(slug);
  if (!unavailable(base)) return base;

  for (let suffix = 2; ; suffix += 1) {
    const candidate = withSuffix(base, suffix);
    if (!unavailable(candidate)) return candidate;
  }
}

// What a viewer may see, resolved from their capabilities by the caller: this
// layer stays free of the request context, as the rest of the file does.
export interface PageVisibility {
  // Whose pages to list. Absent lists everyone's, which edit_others_* grants.
  authorId?: string;
}

export interface PageListQuery {
  search?: string;
  status?: PageStatus;
  // Lists the pages of any of these types, each under its own visibility. An empty list lists
  // none; without scopes, every type is listed.
  scopes?: { pageType: string; visibility?: PageVisibility }[];
  // The list is ordered by updatedAt, the one order its index serves.
  sortDirection?: "asc" | "desc";
  page?: number;
  perPage?: number;
}

function visibilityFilters(visibility: PageVisibility) {
  const filters = [];

  // Without edit_others_*, a list of pages you cannot open reads as broken,
  // so they are hidden rather than shown and refused.
  if (visibility.authorId !== undefined) {
    filters.push(eq(pages.authorId, visibility.authorId));
  }

  return filters;
}

// Whether the page list shows the page: the same filters, so a single load and the list agree.
export async function isPageListed(id: number, visibility: PageVisibility): Promise<boolean> {
  const [found] = await db
    .select({ id: pages.id })
    .from(pages)
    .where(and(eq(pages.id, id), ne(pages.status, "trash"), ...visibilityFilters(visibility)));
  return found !== undefined;
}

// A page plus its author, joined rather than stored so a user rename cannot
// leave a stale name. The author fields are null if the author is gone.
export interface PageWithAuthor {
  id: number;
  slug: string;
  title: string;
  status: PageStatus;
  pageType: string;
  updatedAt: Date;
  authorName: string | null;
  authorEmail: string | null;
  // The url of the page's canonical route. Null while the page has no route, as a draft.
  urlPath: string | null;
  // Present only on a page that holds a special type.
  specialType?: string;
}

// Paged in the database rather than in the table component: unlike the declared
// templates, pages have no bounded count.
export async function listPagesPaged(
  query: PageListQuery = {}
): Promise<{ entries: PageWithAuthor[]; total: number }> {
  const perPage = Math.max(1, query.perPage ?? 20);
  const page = Math.max(1, query.page ?? 1);

  const filters = [];
  // Under the minimum the search is ignored: a trigram index cannot serve it.
  const search = searchText(query.search);
  if (search) {
    filters.push(ilike(pages.title, `%${escapeLike(search)}%`));
  }
  if (query.status) filters.push(eq(pages.status, query.status));

  // Trash is a destination, not a state to browse past: asked for by name or
  // not listed at all.
  if (query.status !== "trash") filters.push(ne(pages.status, "trash"));

  // Each type is listed under its own visibility, which differs by type.
  if (query.scopes) {
    if (query.scopes.length === 0) return { entries: [], total: 0 };

    filters.push(
      or(
        ...query.scopes.map((scope) =>
          and(eq(pages.pageType, scope.pageType), ...(scope.visibility ? visibilityFilters(scope.visibility) : []))
        )
      )
    );
  }

  const where = filters.length > 0 ? and(...filters) : undefined;

  const direction = query.sortDirection === "asc" ? asc : desc;

  // leftJoin, not innerJoin: a page whose author has somehow gone must still
  // list, rather than disappearing from the table.
  const joined = await db
    .select({ page: pageColumns, name: user.name, email: user.email })
    .from(pages)
    .leftJoin(user, eq(pages.authorId, user.id))
    .where(where)
    .orderBy(direction(pages.updatedAt))
    .limit(perPage)
    .offset((page - 1) * perPage);

  const urls = await pageCanonicalUrls(joined.map((found) => found.page));

  const entries = joined.map((found) => ({
    id: found.page.id,
    slug: found.page.slug,
    title: found.page.title,
    status: found.page.status,
    pageType: found.page.pageType,
    updatedAt: found.page.updatedAt,
    authorName: found.name,
    authorEmail: found.email,
    urlPath: urls.get(found.page.id) ?? null,
    ...(found.page.specialType !== null && { specialType: found.page.specialType }),
  }));

  const [counted] = await db
    .select({ value: count() })
    .from(pages)
    .where(where);

  return { entries, total: counted?.value ?? 0 };
}

export async function deletePageById(
  id: number,
  executor: DbExecutor = db
): Promise<boolean> {
  const deleted = await executor.delete(pages).where(eq(pages.id, id)).returning({ id: pages.id });
  return deleted.length > 0;
}
