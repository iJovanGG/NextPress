import type {
  AdminMenuPageDecl,
  AdminMenuSubPageDecl,
} from "NextPress/admin-menu/adminMenuRegistry";
import { CoreCapabilities } from "NextPress/authorization/capabilityKeys";

// Core's own sidebar items. Registered like an addon's so that an addon can
// hang a subPage off one by parentKey, and so one merged sort orders them all.
// Page types register separately -- they are declared, not hardcoded.

// Ten apart, leaving room to slot an item between two without renumbering.
// Page types take the range below this, so content leads the menu.
const CORE_PAGES: AdminMenuPageDecl[] = [
  {
    key: "view-site",
    icon: "globe",
    label: "View site",
    href: "/",
    order: 1,
    capability: CoreCapabilities.CpanelAccess,
  },
  {
    key: "dashboard",
    icon: "grid",
    label: "Dashboard",
    href: "/cpanel/dashboard",
    order: 5,
    capability: CoreCapabilities.CpanelAccess,
  },
  {
    key: "media",
    icon: "image",
    label: "Media",
    href: "/cpanel/media",
    order: 20,
    capability: CoreCapabilities.MediaUpload,
  },
  {
    key: "templates",
    icon: "box-cube",
    label: "Templates",
    href: "/cpanel/templates",
    order: 30,
    capability: CoreCapabilities.ManageTemplates,
  },
  {
    key: "plugins",
    icon: "plug-in",
    label: "Plugins",
    href: "/cpanel/plugins",
    order: 40,
    capability: CoreCapabilities.ManagePlugins,
  },
  {
    key: "themes",
    icon: "brush",
    label: "Themes",
    href: "/cpanel/themes",
    order: 6,
    capability: CoreCapabilities.ManageOptions,
  },
  {
    key: "users",
    icon: "group",
    label: "Users",
    href: "/cpanel/users",
    order: 50,
    capability: CoreCapabilities.ListUsers,
  },
  {
    key: "menus",
    icon: "list",
    label: "Menus",
    href: "/cpanel/menus",
    order: 60,
    capability: CoreCapabilities.ManageMenus,
  },
  {
    key: "options",
    icon: "gear",
    label: "Options",
    href: "/cpanel/options",
    order: 70,
    capability: CoreCapabilities.ManageOptions,
  },
  {
    key: "mail-templates",
    icon: "mail-line",
    label: "Mail templates",
    href: "/cpanel/mail-templates",
    order: 80,
    capability: CoreCapabilities.ManageMailTemplates,
  },
  {
    key: "forms",
    icon: "task",
    label: "Forms",
    href: "/cpanel/forms",
    order: 65,
    capability: CoreCapabilities.ManageForms,
  },
];

// Core's first subPages. The parent keeps its own href and the first child
// repeats it, which is the idiom page types already use for "All <type>".
const CORE_SUB_PAGES: AdminMenuSubPageDecl[] = [
  {
    parentKey: "options",
    label: "General",
    href: "/cpanel/options",
    order: 10,
    capability: CoreCapabilities.ManageOptions,
  },
  {
    parentKey: "options",
    label: "Page builder",
    href: "/cpanel/options/page-builder",
    order: 20,
    capability: CoreCapabilities.ManageOptions,
  },
  {
    parentKey: "options",
    label: "Special Pages",
    href: "/cpanel/options/special-pages",
    order: 30,
    capability: CoreCapabilities.ManageOptions,
  },
  {
    parentKey: "options",
    label: "SEO",
    href: "/cpanel/options/seo",
    order: 40,
    capability: CoreCapabilities.ManageOptions,
  },
  {
    parentKey: "options",
    label: "CDN",
    href: "/cpanel/options/cdn",
    order: 50,
    capability: CoreCapabilities.ManageOptions,
  },
  {
    parentKey: "themes",
    label: "All themes",
    href: "/cpanel/themes",
    order: 10,
    capability: CoreCapabilities.ManageOptions,
  },
  {
    parentKey: "themes",
    label: "Variables",
    href: "/cpanel/themes/variables",
    order: 20,
    capability: CoreCapabilities.ManageOptions,
  },
  {
    parentKey: "users",
    label: "All Users",
    href: "/cpanel/users",
    order: 10,
    capability: CoreCapabilities.ListUsers,
  },
  {
    parentKey: "users",
    label: "Roles",
    href: "/cpanel/users/roles/pageelementpermissions",
    order: 20,
    capability: CoreCapabilities.ManageRolePageElementPermissions,
  },
];

export const CORE_ADMIN_MENU_LINKS = { pages: CORE_PAGES, subPages: CORE_SUB_PAGES };
