import type { RouteMatch } from "NextPress/db/queries/routes";
import { routeTypes } from "NextPress/db/schema/routes";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { isSegmentOnlyTarget, pageTargetType } from "./routeTypes";

const CORE_PAGE_TARGET_TYPE = pageTargetType(CORE_PAGE_TYPE);

interface Candidate {
  match: RouteMatch;
  // The record's own route type, which a canonical record turned into a redirect to
  // its fallback keeps.
  rank: number;
}

// An inactive canonical record whose fallback is active leads to the fallback's
// url; any other inactive record is dropped.
function liveCandidate(
  match: RouteMatch,
  isActive: (targetType: string) => boolean
): Candidate | undefined {
  const rank = routeTypes.indexOf(match.routeType);
  if (isActive(match.targetType)) return { match, rank };

  const { fallbackTargetType, fallbackPath } = match;
  if (
    match.routeType === "canonical" &&
    fallbackTargetType !== null &&
    fallbackPath !== null &&
    isActive(fallbackTargetType)
  ) {
    return { match: { ...match, routeType: "redirect", redirectPath: fallbackPath }, rank };
  }
  return undefined;
}

// Every record that matched the url, best first: canonical, then fallback, then
// an old url; core over a typed page, or by recency among two redirects. A page
// type's root never renders, so it is dropped; its redirects are kept.
export function rankRouteMatches(
  matches: RouteMatch[],
  isActive: (targetType: string) => boolean
): RouteMatch[] {
  return matches
    .filter(
      (match) => match.routeType === "redirect" || !isSegmentOnlyTarget(match.targetType)
    )
    .map((match) => liveCandidate(match, isActive))
    .filter((candidate) => candidate !== undefined)
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.match.routeType === "redirect"
          ? 0
          : Number(b.match.targetType === CORE_PAGE_TARGET_TYPE) -
            Number(a.match.targetType === CORE_PAGE_TARGET_TYPE)) ||
        b.match.updatedAt.getTime() - a.match.updatedAt.getTime()
    )
    .map((candidate) => candidate.match);
}
