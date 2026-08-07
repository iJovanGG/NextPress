import path from "node:path";
import { CORE_KEY, type ActivatedAddon } from "NextPress/addons/types";
import { nextpressRegistries, pluginRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_ROLES } from "NextPress/authorization/coreCapabilities";
import { CORE_ADMIN_MENU_LINKS } from "NextPress/admin-menu/coreAdminMenu";
import {
  CORE_ARCHIVE_LAYOUT_DEFAULT,
  CORE_ARCHIVE_LAYOUT_STYLES_DEFAULT,
  CORE_PAGE_TYPES,
} from "NextPress/page-types/corePageTypes";
import { COMMON_PAGE_OPTION_GROUPS, COMMON_PAGE_OPTIONS } from "NextPress/page-types/commonPageOptions";
import { CORE_TERM_OPTIONS } from "NextPress/taxonomies/coreTermOptions";
import { CORE_TAXONOMY_OPTIONS } from "NextPress/taxonomies/coreTaxonomyOptions";
import { CORE_FUNCTIONAL_MENU_ITEMS } from "NextPress/menus/coreFunctionalMenuItems";
import { CORE_MAIL_TEMPLATES } from "NextPress/mail/coreMailTemplates";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { CORE_STYLESHEETS } from "NextPress/head/coreStylesheets";
import { CORE_PAGE_ELEMENTS } from "NextPress/page-builder/elements/corePageElements";
import { CORE_TOPBAR_ITEMS } from "NextPress/cpanel-bar/coreTopbarItems";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";

// The host's own contributions, registered like an addon's so every consumer
// reads one list. Never unregistered.
function coreAddon(): ActivatedAddon {
  return {
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: path.resolve(process.cwd(), "nextpress"),
    manifest: {
      name: CORE_KEY,
      roles: CORE_ROLES,
      adminMenuLinks: CORE_ADMIN_MENU_LINKS,
      pageTypes: CORE_PAGE_TYPES,
      pageOptionGroups: COMMON_PAGE_OPTION_GROUPS,
      pageOptions: COMMON_PAGE_OPTIONS,
      termOptions: CORE_TERM_OPTIONS,
      taxonomyOptions: CORE_TAXONOMY_OPTIONS,
      functionalMenuItems: CORE_FUNCTIONAL_MENU_ITEMS,
      mailTemplates: CORE_MAIL_TEMPLATES,
      stylesheets: CORE_STYLESHEETS,
      pageElements: CORE_PAGE_ELEMENTS,
      topbarItems: CORE_TOPBAR_ITEMS,
      specialPages: CORE_SPECIAL_PAGES,
      coreArchiveLayout: { content: CORE_ARCHIVE_LAYOUT_DEFAULT, styles: CORE_ARCHIVE_LAYOUT_STYLES_DEFAULT },
    },
  };
}

// Once per process, before any addon, so core's names are taken first and an
// addon claiming one loses rather than winning by load order.
export function registerCore(): void {
  const core = coreAddon();
  for (const registry of pluginRegistries()) registry.register(core);
  nextpressRegistries.targetTypes.sync({ pageTypes: [CORE_PAGE_TYPE], taxonomies: [] });
}
