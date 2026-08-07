import type { MenuRoute } from "NextPress/db/queries/menus";
import type { FlatMenuEntry } from "NextPress/menus/menuEditorTree";

// One draggable entry of the left panel: a route or a functional item.
export interface MenuSourceItem {
  key: string;
  // Copied into the dropped item's label; may be empty for a route.
  label: string;
  text: string;
  routeId: number | null;
  urlPath: string | null;
  functionName: string | null;
}

export interface MenuSourceGroup {
  key: string;
  title: string;
  items: MenuSourceItem[];
  hasMore: boolean;
}

export interface EditorMenuEntry extends FlatMenuEntry {
  label: string;
  // Null once the route is deleted: the item is a dead link.
  routeId: number | null;
  urlPath: string | null;
  functionName: string | null;
  customUrl: string | null;
  openInNewTab: boolean;
  // A functional item whose name is not registered, e.g. its addon is inactive.
  inactive: boolean;
}

export type MenuActionResult = { ok: true } | { error: string };

export function routeSourceItem(route: MenuRoute): MenuSourceItem {
  return {
    key: `route:${route.routeId}`,
    label: route.label ?? "",
    text: route.label || `/${route.urlPath}`,
    routeId: route.routeId,
    urlPath: route.urlPath,
    functionName: null,
  };
}
