import type { StoredMenuItem } from "NextPress/db/queries/menus";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface NextpressMenuItem {
  label: string;
  // Null for a dead link: its route was deleted, or neither it nor its
  // fallback is active.
  link: string | null;
  newTab: boolean;
  children: NextpressMenuItem[];
}

// A placeholder until getMenu calls its function. The label is the one the
// admin typed, used when the function returns none.
export interface NextpressFuncMenuItem extends NextpressMenuItem {
  functionName: string;
}

export interface MenuTree {
  menuItems: NextpressMenuItem[];
  // The functional nodes inside menuItems, so getMenu finds them without a walk.
  funcMenuItems: NextpressFuncMenuItem[];
}

// The route's url while its target type is active, else its fallback's.
function routeLink(item: StoredMenuItem): string | null {
  if (item.urlPath !== null && item.targetType !== null && nextpressRegistries.targetTypes.isActive(item.targetType)) {
    return `/${item.urlPath}`;
  }
  if (
    item.fallbackUrlPath !== null &&
    item.fallbackTargetType !== null &&
    nextpressRegistries.targetTypes.isActive(item.fallbackTargetType)
  ) {
    return `/${item.fallbackUrlPath}`;
  }
  return null;
}

// A functional item's stored children are ignored: its function supplies them.
export function buildMenuTree(items: StoredMenuItem[]): MenuTree {
  const childrenOf = Map.groupBy(items, (item) => item.parentId);
  const funcMenuItems: NextpressFuncMenuItem[] = [];

  function build(parentId: number | null): NextpressMenuItem[] {
    return (childrenOf.get(parentId) ?? [])
      .filter(
        (item) =>
          item.menuItemType === "route" ||
          (item.menuItemType === "customUrl" && item.customUrl !== null) ||
          (item.menuItemType === "functional" && item.functionalMenuItemName !== null)
      )
      .sort((a, b) => a.position - b.position)
      .map((item) => {
        if (item.menuItemType === "functional") {
          const funcItem: NextpressFuncMenuItem = {
            label: item.label,
            link: null,
            newTab: false,
            children: [],
            functionName: item.functionalMenuItemName!,
          };
          funcMenuItems.push(funcItem);
          return funcItem;
        }

        if (item.menuItemType === "customUrl") {
          return {
            label: item.label,
            link: item.customUrl,
            newTab: item.openInNewTab,
            children: build(item.id),
          };
        }

        return {
          label: item.label,
          link: routeLink(item),
          newTab: false,
          children: build(item.id),
        };
      });
  }

  return { menuItems: build(null), funcMenuItems };
}
