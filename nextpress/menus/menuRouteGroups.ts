import {
  MENU_ROUTES_PER_PAGE,
  listMenuRoutesPage,
  type MenuRoute,
} from "NextPress/db/queries/menus";
import { pageTargetType, taxonomyRootTargetType, taxonomyTargetType } from "NextPress/routing/routeTypes";
import { taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface MenuRouteGroup {
  key: string;
  title: string;
  // The active target types its routes are stored under.
  targetTypes: string[];
}

// One group per declared page type, then one per routable taxonomy. Only
// registered ones count: an inactive addon's urls do not render.
export function menuRouteGroups(): MenuRouteGroup[] {
  return [
    ...nextpressRegistries.pageTypes.declared().map((pageType) => ({
      key: pageTargetType(pageType.name),
      title: pageType.pluralLabel ?? pageType.label ?? pageType.name,
      targetTypes: nextpressRegistries.targetTypes.activeForPageType(pageType.name),
    })),
    ...nextpressRegistries.taxonomies.values()
      .filter((taxonomy) => taxonomy.routable)
      .map((taxonomy) => ({
        key: taxonomyTargetType(taxonomy.name),
        title: taxonomyLabel(taxonomy),
        targetTypes: [taxonomyRootTargetType(taxonomy.name), taxonomyTargetType(taxonomy.name)],
      })),
  ];
}

// More pages exist while a page comes back full.
export async function listGroupRoutesPage(
  group: MenuRouteGroup,
  page: number
): Promise<{ routes: MenuRoute[]; hasMore: boolean }> {
  const routes = await listMenuRoutesPage(group.targetTypes, page);
  return { routes, hasMore: routes.length === MENU_ROUTES_PER_PAGE };
}
