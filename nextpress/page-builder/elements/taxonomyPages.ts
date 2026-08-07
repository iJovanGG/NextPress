import type { NpPage } from "NextPress/db/queries/pageLookup";
import { FEATURED_IMAGE_OPTION } from "NextPress/page-types/commonPageOptions";
import type { CoreDataLoader } from "NextPress/page-builder/registry/types";
import type { PublicPickedMedia } from "NextPress/media/pickedMedia";
import type { PageCard, TaxonomyPagesData } from "./taxonomyPagesView";
import { getRequestContext, type TaxonomyRequestContext } from "NextPress/request-store/requestStore";

export const DEFAULT_PER_PAGE = 20;
const MAX_PER_PAGE = 100;

// A stored value is not revalidated on read, so anything else is the default.
export function clampPerPage(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return DEFAULT_PER_PAGE;
  return Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(raw)));
}

// A missing, non-integer or below-1 value reads as page 1.
export function currentPageOf(raw: string | string[] | undefined): number {
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (text === undefined || !/^\d+$/.test(text)) return 1;
  return Math.max(1, Number(text));
}

function featuredImageOf(page: NpPage): PublicPickedMedia | undefined {
  const value: unknown = page.meta[FEATURED_IMAGE_OPTION];
  if (typeof value !== "object" || value === null) return undefined;

  const media = value as PublicPickedMedia;
  return typeof media.sizes?.full?.key === "string" ? media : undefined;
}

function cardOf(page: NpPage): PageCard {
  const image = featuredImageOf(page);
  return {
    id: page.id,
    title: page.title,
    urlPath: page.urlPath,
    publishedAt: page.publishedAt ? page.publishedAt.toISOString() : null,
    ...(image && { image }),
  };
}

// Imported here, not at the top: the database client throws at import without a connection
// string, and the element registry is imported where there is none.
async function pagesOfArchive(request: TaxonomyRequestContext, page: number, perPage: number) {
  const { getPagesForTaxonomy, getPagesForTerm } = await import("NextPress/db/queries/pageLookup");
  const paging = { page, perPage };
  return request.taxonomyRoot
    ? getPagesForTaxonomy(request.taxonomyName, paging)
    : getPagesForTerm(request.termId, true, paging);
}

function isArchive(request: object | undefined): request is TaxonomyRequestContext {
  return request !== undefined && "taxonomyName" in request;
}

// Null outside an archive.
export const loadTaxonomyPagesData: CoreDataLoader = async ({
  settings,
  params,
  searchParams,
}): Promise<TaxonomyPagesData | null> => {
  const request = getRequestContext();
  if (!isArchive(request)) return null;

  const perPage = clampPerPage(settings.perPage);
  const { page: pageParam, ...query } = searchParams;
  const page = currentPageOf(pageParam);

  const { entries, total } = await pagesOfArchive(request, page, perPage);
  const slug = params.slug;
  const segments = Array.isArray(slug) ? slug : [];

  return {
    cards: entries.map(cardOf),
    page,
    lastPage: Math.max(1, Math.ceil(total / perPage)),
    basePath: `/${segments.join("/")}`,
    query,
  };
};
