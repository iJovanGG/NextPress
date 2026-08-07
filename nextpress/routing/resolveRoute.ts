import { permanentRedirect } from "next/navigation";
import type { PageEntry } from "NextPress/db/queries/pages";
import { cachedPageById } from "NextPress/page-content/cachedPages";
import { lookupRoute, type RouteMatch } from "NextPress/db/queries/routes";
import { findTerm, listTermParents, type TermNode, type TermParent } from "NextPress/db/queries/terms";
import { rankRouteMatches } from "./rankRouteMatches";
import { pageTypeOfTarget, taxonomyOfRootTarget, taxonomyOfTermTarget } from "./routeTypes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { RegisteredTaxonomy } from "NextPress/registries/types/taxonomies";

// A taxonomy's root, or one of its terms. `parents` is empty on the root and
// for a top-level term.
export interface ArchiveTarget {
  taxonomy: RegisteredTaxonomy;
  term?: TermNode;
  parents: TermParent[];
}

export type ResolvedRoute =
  | { kind: "page"; page: PageEntry }
  | { kind: "archive"; archive: ArchiveTarget };

async function publishedPageOfType(
  pageId: number | null,
  pageType: string
): Promise<PageEntry | undefined> {
  if (pageId === null) return undefined;

  const page = await cachedPageById(pageId);
  return page?.status === "published" && page.pageType === pageType
    ? page
    : undefined;
}

// A record of an inactive taxonomy never reaches here: the ranking drops it.
async function archiveOf(match: RouteMatch): Promise<ArchiveTarget | undefined> {
  const rootName = taxonomyOfRootTarget(match.targetType);
  const taxonomy = nextpressRegistries.taxonomies.getRoutable(rootName ?? taxonomyOfTermTarget(match.targetType));
  if (!taxonomy) return undefined;
  if (rootName !== undefined) return { taxonomy, parents: [] };

  if (match.targetId === null) return undefined;
  const term = await findTerm(match.targetId);
  if (term?.taxonomy !== taxonomy.name) return undefined;

  return { taxonomy, term, parents: await listTermParents(term) };
}

async function pageOf(match: RouteMatch): Promise<PageEntry | undefined> {
  const pageTypeName = pageTypeOfTarget(match.targetType);
  if (pageTypeName === undefined) return undefined;
  return publishedPageOfType(match.targetId, pageTypeName);
}

// What a public URL serves. A canonical candidate that renders nothing -- a
// draft, or a type's root -- falls through to the next best rather than ending
// the search. A `redirect` route sends the browser on immediately, without
// checking that the url it moved to still renders.
export async function resolveRoute(segments: string[]): Promise<ResolvedRoute | undefined> {
  const ranked = rankRouteMatches(await lookupRoute(segments), (targetType) =>
    nextpressRegistries.targetTypes.isActive(targetType)
  );

  for (const match of ranked) {
    if (match.routeType === "redirect") {
      permanentRedirect(`/${match.redirectPath}`);
    }

    const page = await pageOf(match);
    if (page) return { kind: "page", page };

    const archive = await archiveOf(match);
    if (archive) return { kind: "archive", archive };
  }

  return undefined;
}
