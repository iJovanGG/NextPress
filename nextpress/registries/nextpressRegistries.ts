import { ElementRegistry } from "NextPress/registries/elementRegistry";
import { ClientComponentRegistry } from "NextPress/registries/clientComponentRegistry";
import { SsrComponentRegistry } from "NextPress/registries/ssrComponentRegistry";
import { MailRegistry } from "NextPress/mail/mailRegistry";
import { AdminPageRegistry } from "NextPress/admin-addon-pages/adminPageRegistry";
import { AdminMenuRegistry } from "NextPress/admin-menu/adminMenuRegistry";
import { ApiRouteRegistry } from "NextPress/registries/apiRegistry";
import { ServerActionRegistry } from "NextPress/server-actions/serverActionRegistry";
import { FunctionalMenuItemRegistry } from "NextPress/menus/functionalMenuItemRegistry";
import { RoleRegistry } from "NextPress/authorization/roleRegistry";
import { PageTypeRegistry } from "NextPress/page-types/pageTypeRegistry";
import { TaxonomyRegistry } from "NextPress/taxonomies/taxonomyRegistry";
import { ThemeRegistry } from "NextPress/registries/themeRegistry";
import { FileRegistry } from "NextPress/registries/fileRegistry";
import { RouteRegistry } from "NextPress/routing/routeRegistry";
import { CronRegistry } from "NextPress/cron/cronRegistry";
import { TargetTypeRegistry } from "NextPress/routing/targetTypeRegistry";
import { StylesheetRegistry } from "NextPress/head/stylesheetRegistry";
import { MetaTagRegistry } from "NextPress/head/metaTagRegistry";
import { TopbarItemRegistry } from "NextPress/cpanel-bar/topbarItemRegistry";
import { SpecialPageRegistry } from "NextPress/special-pages/specialPageRegistry";
import { ColorRegistry } from "NextPress/theme-variables/addonColorRegistry";
import type { AddonRegistry } from "NextPress/addons/types";

// Every registry. Server-only: a client component that also renders in the
// browser reads globalThis.__NEXTPRESS_REGISTRIES__ instead, which is empty
// there.
export interface NextpressRegistries {
  elements: ElementRegistry;
  clientComponents: ClientComponentRegistry;
  ssrComponents: SsrComponentRegistry;
  mail: MailRegistry;
  adminPages: AdminPageRegistry;
  adminMenu: AdminMenuRegistry;
  apiRoutes: ApiRouteRegistry;
  serverActions: ServerActionRegistry;
  functionalMenuItems: FunctionalMenuItemRegistry;
  stylesheets: StylesheetRegistry;
  metaTags: MetaTagRegistry;
  topbarItems: TopbarItemRegistry;
  specialPages: SpecialPageRegistry;
  colors: ColorRegistry;
  roles: RoleRegistry;
  pageTypes: PageTypeRegistry;
  taxonomies: TaxonomyRegistry;
  theme: ThemeRegistry;
  files: FileRegistry;
  // Core's own; no addon writes to these.
  routes: RouteRegistry;
  cron: CronRegistry;
  targetTypes: TargetTypeRegistry;
}

function createRegistries(): NextpressRegistries {
  const adminMenu = new AdminMenuRegistry();

  const elements: ElementRegistry = new ElementRegistry(() => clientComponents);
  const clientComponents = new ClientComponentRegistry(elements);

  const specialPages = new SpecialPageRegistry();

  const pageTypes: PageTypeRegistry = new PageTypeRegistry(adminMenu, () => taxonomies, specialPages);
  const taxonomies = new TaxonomyRegistry(adminMenu, pageTypes, specialPages);

  return {
    elements,
    clientComponents,
    ssrComponents: new SsrComponentRegistry(),
    mail: new MailRegistry(),
    adminPages: new AdminPageRegistry(),
    adminMenu,
    apiRoutes: new ApiRouteRegistry(),
    serverActions: new ServerActionRegistry(),
    functionalMenuItems: new FunctionalMenuItemRegistry(),
    stylesheets: new StylesheetRegistry(),
    metaTags: new MetaTagRegistry(),
    topbarItems: new TopbarItemRegistry(),
    specialPages,
    colors: new ColorRegistry(),
    roles: new RoleRegistry(),
    pageTypes,
    taxonomies,
    theme: new ThemeRegistry(),
    files: new FileRegistry(),
    routes: new RouteRegistry(),
    cron: new CronRegistry(),
    targetTypes: new TargetTypeRegistry(pageTypes, taxonomies),
  };
}

// On globalThis because Next evaluates a module once per graph (instrumentation,
// RSC, SSR, route handlers) with no shared module cache.
declare global {
  var __NEXTPRESS_REGISTRIES__: NextpressRegistries | undefined;
}

export const nextpressRegistries = (globalThis.__NEXTPRESS_REGISTRIES__ ??= createRegistries());

// The registries a plugin writes to, and core, in registration order: page
// types before taxonomies, so a taxonomy's menu entry finds its type's.
export function pluginRegistries(): AddonRegistry[] {
  const registries = nextpressRegistries;
  return [
    registries.elements,
    registries.clientComponents,
    registries.ssrComponents,
    registries.mail,
    registries.adminPages,
    registries.adminMenu,
    registries.apiRoutes,
    registries.serverActions,
    registries.functionalMenuItems,
    registries.stylesheets,
    registries.metaTags,
    registries.topbarItems,
    registries.specialPages,
    registries.colors,
    registries.roles,
    registries.pageTypes,
    registries.taxonomies,
    registries.files,
  ];
}

// A theme writes to everything a plugin does, plus the theme registry.
export function themeRegistries(): AddonRegistry[] {
  return [...pluginRegistries(), nextpressRegistries.theme];
}
