import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "../client";
import { pages } from "../schema/pages";
import { routes } from "../schema/routes";
import type { RouteMatch } from "./routes";
import { rankRouteMatches } from "NextPress/routing/rankRouteMatches";
import { pageTypeOfTarget } from "NextPress/routing/routeTypes";
import { NO_INDEX_OPTION } from "NextPress/page-types/commonPageOptions";

export interface SitemapEntry {
  // The URL path without a leading slash; empty for the home page.
  path: string;
  lastModified: Date;
}

interface SitemapCandidate {
  match: RouteMatch;
  lastModified: Date;
  // A search engine should not be sent here: noindex, or a special type that is noindex.
  excluded: boolean;
}

// The URLs a search engine should index, each at the URL the route resolver serves. The best route per URL wins first and is excluded afterwards, so a noindex winner does not hand its URL to a route the site never serves.
export async function listSitemapEntries({
  activeTargetTypes,
  noIndexSpecialTypes,
}: {
  activeTargetTypes: string[];
  noIndexSpecialTypes: string[];
}): Promise<SitemapEntry[]> {
  if (activeTargetTypes.length === 0) return [];

  const noIndexSpecial =
    noIndexSpecialTypes.length > 0
      ? sql`coalesce(${inArray(pages.specialType, noIndexSpecialTypes)}, false)`
      : sql`false`;

  const found = await db
    .select({
      id: routes.id,
      refId: routes.refId,
      slug: routes.slug,
      routeType: routes.routeType,
      targetType: routes.targetType,
      targetId: routes.targetId,
      urlPath: routes.urlPath,
      routeUpdatedAt: routes.updatedAt,
      pageType: pages.pageType,
      lastModified: pages.updatedAt,
      excluded: sql<boolean>`(
        ${pages.meta}->>${NO_INDEX_OPTION}::text = 'true'
        or ${noIndexSpecial}
      )`,
    })
    .from(routes)
    .innerJoin(pages, eq(pages.id, routes.targetId))
    .where(
      and(
        ne(routes.routeType, "redirect"),
        inArray(routes.targetType, activeTargetTypes),
        eq(pages.status, "published"),
        isNull(pages.deletedAt)
      )
    );

  const byPath = new Map<string, SitemapCandidate[]>();
  for (const entry of found) {
    // A route names its page by id only; the page must be of the route's type.
    if (pageTypeOfTarget(entry.targetType) !== entry.pageType) continue;

    const candidate: SitemapCandidate = {
      match: {
        id: entry.id,
        refId: entry.refId,
        slug: entry.slug,
        routeType: entry.routeType,
        targetType: entry.targetType,
        targetId: entry.targetId,
        redirectPath: null,
        fallbackTargetType: null,
        fallbackPath: null,
        updatedAt: entry.routeUpdatedAt,
      },
      lastModified: entry.lastModified,
      excluded: entry.excluded,
    };
    byPath.set(entry.urlPath, [...(byPath.get(entry.urlPath) ?? []), candidate]);
  }

  const entries: SitemapEntry[] = [];
  for (const [path, candidates] of byPath) {
    const winner = rankRouteMatches(
      candidates.map((candidate) => candidate.match),
      (targetType) => activeTargetTypes.includes(targetType)
    )[0];
    const chosen = candidates.find((candidate) => candidate.match.id === winner?.id);

    if (chosen && !chosen.excluded) entries.push({ path, lastModified: chosen.lastModified });
  }

  return entries.sort((a, b) => a.path.localeCompare(b.path));
}
