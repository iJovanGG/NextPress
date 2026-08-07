// An addon's compiled root manifest, with src/ fragments already merged in.
// Kept in step with MANIFEST_KEYS in scripts/lib/merge-manifests.mjs by hand.
import type {
  AdminMenuPage,
  AdminMenuSubPage,
} from "NextPress/admin-menu/types/adminMenu";
import type {
  CapabilityDeclaration,
  RoleDeclaration,
} from "NextPress/authorization/capabilityTypes";
import type { ApiRouteDeclaration } from "NextPress/registries/types/apiRoutes";
import type { ServerActionDeclaration } from "NextPress/server-actions/serverActionRegistry";
import type {
  OmitFromPageOption,
  PageOptionGroupDeclaration,
  PageTypeDeclaration,
} from "NextPress/registries/types/pageTypes";
import type { AddonClientComponent } from "NextPress/registries/types/clientComponents";
import type { AddonPageElement } from "NextPress/registries/types/elements";
import type {
  ThemeArchiveLayoutDefault,
  ThemeLayoutDefault,
  ThemePart,
  ThemeSpecialPageDefault,
} from "NextPress/registries/types/themes";
import type {
  AdminMenuPageDecl,
  AdminMenuSubPageDecl,
} from "NextPress/admin-menu/adminMenuRegistry";
import type { FunctionalMenuItemDeclaration } from "NextPress/menus/functionalMenuItemRegistry";
import type {
  OmitFromTermOption,
  TaxonomyDeclaration,
} from "NextPress/registries/types/taxonomies";
import type { ManifestMailTemplate } from "NextPress/mail/types";
import type { DefaultFiles } from "NextPress/registries/types/defaultFiles";
import type { StylesheetDeclaration } from "NextPress/head/stylesheetRegistry";
import type { MetaTagDeclaration } from "NextPress/head/metaTagRegistry";
import type { TopbarItemDeclaration } from "NextPress/cpanel-bar/topbarItemRegistry";
import type { SpecialPageDecl } from "NextPress/special-pages/specialPageRegistry";
import type { AddonColorDeclaration } from "NextPress/theme-variables/addonColorRegistry";

export interface AddonManifest {
  // root manifest only
  name: string;
  // root manifest only
  description?: string;
  // root manifest only
  author?: string;
  // root manifest only. Semver: x.y.z with an optional -label.
  version?: string;
  // root manifest only. The folder root of the addon must match it.
  type?: "plugin" | "theme";
  // root manifest only. Display name; falls back to name.
  label?: string;
  // root or exactly one fragment
  migrations?: string;
  // merged across fragments
  pageElements?: AddonPageElement[];
  // merged across fragments. "use client" files another plugin file imports --
  // they get a bundle and a name, but never appear in the builder picker.
  clientComponents?: AddonClientComponent[];
  // merged across fragments. Top-level sidebar items; a compiled manifest has
  // their subPages hoisted into adminMenuSubPages.
  adminMenuPages?: AdminMenuPage[];
  // merged across fragments. Second-level pages, each naming the adminMenuKey
  // it hangs under -- which may belong to another addon or to core.
  adminMenuSubPages?: AdminMenuSubPage[];
  // merged across fragments
  apiRoutes?: ApiRouteDeclaration[];
  // merged across fragments
  // compiled manifest only. Generated from the "use server" files.
  serverActions?: ServerActionDeclaration[];
  // merged across fragments. Items a menu can hold, built per request.
  functionalMenuItems?: FunctionalMenuItemDeclaration[];
  // merged across fragments. `owner` is stamped from the plugin name at
  // registration, so a manifest never declares it.
  capabilities?: Omit<CapabilityDeclaration, "owner">[];
  // merged across fragments. The only source of grants: name "admin" here to
  // give the capability to administrators. Never overwrites a role an admin has
  // touched.
  roles?: Omit<RoleDeclaration, "owner">[];
  // merged across fragments. Groups and options may be authored inside the
  // type; the merge promotes them, so a compiled manifest never nests.
  pageTypes?: (Omit<PageTypeDeclaration, "owner"> & {
    pageOptionGroups?: NestedPageOptionGroup[];
    pageOptions?: NestedPageOption[];
  })[];
  // merged across fragments, by name: two addons may contribute to one tab.
  pageOptionGroups?: (Omit<PageOptionGroupDeclaration, "owner"> & {
    options?: NestedGroupOption[];
  })[];
  // merged across fragments
  pageOptions?: OmitFromPageOption<"owner">[];
  // merged across fragments. The compile fills every capability key left out.
  // Term options may be authored inside the taxonomy; the merge promotes them,
  // so a compiled manifest never nests.
  taxonomies?: (TaxonomyDeclaration & {
    termOptions?: OmitFromTermOption<"owner" | "taxonomy">[];
    taxonomyOptions?: OmitFromTermOption<"owner" | "taxonomy">[];
  })[];
  // merged across fragments
  termOptions?: OmitFromTermOption<"owner">[];
  // merged across fragments. Declared like term options, but the values belong to the taxonomy itself.
  taxonomyOptions?: OmitFromTermOption<"owner">[];
  // merged across fragments. A "file:" content path is relative to the
  // fragment that declares it; the compile makes it root-relative.
  mailTemplates?: ManifestMailTemplate[];
  // merged across fragments, top level only. A path url is relative to the
  // fragment that declares it; the compile makes it root-relative.
  stylesheets?: StylesheetDeclaration[];
  // merged across fragments, top level only.
  metaTags?: MetaTagDeclaration[];
  // merged across fragments, top level only. A process path is relative to the
  // fragment that declares it; the compile makes it root-relative.
  topbarItems?: TopbarItemDeclaration[];
  // merged across fragments, top level only.
  specialPages?: SpecialPageDecl[];
  // merged across fragments, top level only. Colors on the Variables page.
  colors?: AddonColorDeclaration[];
  // themes only, root manifest only. A plugin's is dropped at activation.
  header?: ThemePart;
  // themes only, root manifest only. A plugin's is dropped at activation.
  footer?: ThemePart;
  // themes only, root manifest only. A .png, .jpg or .webp file, compiled to
  // the same path. A plugin's is dropped at activation.
  screenshot?: string;
  // themes only, root manifest only. A plugin's is dropped at activation.
  layoutDefaults?: ThemeLayoutDefault[];
  // themes only, root manifest only. A plugin's is dropped at activation.
  archiveLayoutDefaults?: ThemeArchiveLayoutDefault[];
  // themes only, root manifest only. A plugin's is dropped at activation.
  specialPageDefaults?: ThemeSpecialPageDefault[];
}

// What core registers through the same registries: an addon's keys, plus the
// links to core routes, which are not admin pages.
export interface CoreManifest extends AddonManifest {
  adminMenuLinks?: {
    pages: AdminMenuPageDecl[];
    subPages: AdminMenuSubPageDecl[];
  };
  // The default of the archive layout that a taxonomy without its own falls back to.
  coreArchiveLayout?: DefaultFiles;
}

// Nested in a pageType, which supplies the `pageType` they may not declare.
type NestedPageOptionGroup = Omit<
  PageOptionGroupDeclaration,
  "owner" | "pageType"
> & {
  options?: NestedGroupOption[];
};

type NestedPageOption = OmitFromPageOption<"owner" | "pageType">;

// Nested in a group, which supplies both the type and the group.
type NestedGroupOption = OmitFromPageOption<"owner" | "pageType" | "group">;
