import { notFound } from "next/navigation";
import {
  listMenuItems,
  listMenuNames,
} from "NextPress/db/queries/menus";
import { canCurrentUserManageMenus } from "NextPress/guards/sectionGuards";
import { flattenItems } from "NextPress/menus/menuEditorTree";
import { PRIMARY_MENU } from "NextPress/menus/menuNames";
import { listGroupRoutesPage, menuRouteGroups } from "NextPress/menus/menuRouteGroups";
import MenuEditor from "./MenuEditor";
import {
  routeSourceItem,
  type EditorMenuEntry,
  type MenuSourceGroup,
} from "./menuEditorTypes";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export default async function MenusPage({
  searchParams,
}: {
  searchParams: Promise<{ menu?: string | string[] }>;
}) {
  // notFound, not a 403: a screen you cannot reach should not confirm it
  // exists. The menu filters on the same capability.
  if (!(await canCurrentUserManageMenus())) notFound();

  const { menu } = await searchParams;
  const names = await listMenuNames();
  const selected =
    typeof menu === "string" && names.includes(menu) ? menu : PRIMARY_MENU;

  const [storedItems, routeGroups] = await Promise.all([
    listMenuItems(selected),
    Promise.all(
      menuRouteGroups().map(async (group): Promise<MenuSourceGroup> => {
        const { routes, hasMore } = await listGroupRoutesPage(group, 1);
        return {
          key: group.key,
          title: group.title,
          items: routes.map(routeSourceItem),
          hasMore,
        };
      })
    ),
  ]);

  const functionalGroup: MenuSourceGroup = {
    key: "functional",
    title: "Functional items",
    items: nextpressRegistries.functionalMenuItems.values().map((item) => ({
      key: `functional:${item.name}`,
      label: item.label,
      text: item.label,
      routeId: null,
      urlPath: null,
      functionName: item.name,
    })),
    hasMore: false,
  };

  const entries: EditorMenuEntry[] = flattenItems(storedItems).map(({ item, depth }) => ({
    key: `item-${item.id}`,
    depth,
    leaf: item.menuItemType === "functional",
    label: item.label,
    routeId: item.routeId,
    urlPath: item.urlPath,
    functionName: item.functionalMenuItemName,
    customUrl: item.customUrl,
    openInNewTab: item.openInNewTab,
    inactive:
      item.functionalMenuItemName !== null &&
      !nextpressRegistries.functionalMenuItems.get(item.functionalMenuItemName),
  }));

  return (
    <AdminPage
      title="Menus"
      description={
        <>
          Drag pages from the left into the menu, or add a custom URL. Drag an
          item right to nest it.
        </>
      }
    >
      <MenuEditor
        key={selected}
        names={names}
        selected={selected}
        initialEntries={entries}
        groups={[...routeGroups, functionalGroup]}
      />
    </AdminPage>
  );
}
