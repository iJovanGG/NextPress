import type { TemplateDeclaration } from "NextPress/registries/types/templates";
import type { DefaultFiles } from "NextPress/registries/types/defaultFiles";
import type { SettingField } from "NextPress/page-builder/element-settings/settingsTypes";

// The host's own page type, under the reserved "core" owner as capabilities
// are. Every record has a type, so pages predating them read as this.
export const CORE_PAGE_TYPE = "page";

// A group or option targeting "*" applies to every declared type, including
// ones declared after it. No type may be named this, or it could never be
// addressed.
export const ALL_PAGE_TYPES = "*";

// A page's option values by option key. Keys are global, so an addon prefixes
// its own with its name, e.g. "blog:featured".
export type PageMeta = Record<string, unknown>;

// Where the page's stylesheet is: its R2 key plus a content version. Not a
// declared option, so the option merge drops it from a client payload and only
// savePage writes it.
export const PAGE_STYLESHEET_OPTION = "core:pageStylesheet";

// What a page type is, as an addon declares it. `owner` is stamped at
// registration, never read from the manifest body.
export interface PageTypeDeclaration {
  name: string;
  label?: string;
  // The cpanel list's heading and menu entry. Falls back to the label.
  pluralLabel?: string;
  // Prefixes every URL of this type: "post" serves a page slugged "hello" at
  // /post/hello. One segment, required of every addon's type, and held as the
  // type's root route, so changing it here moves every URL of the type at once.
  slug?: string;
  // The frame every page of this type renders in. Absent, or with no content,
  // the type uses the layout of the core page type.
  // The content file holds the default tree. Both paths are relative to the manifest fragment.
  layout?: DefaultFiles;
  // The starting content of a new page of this type. Absent, a new page is empty.
  // The content file holds the default content by region name. Both paths are relative
  // to the manifest fragment.
  pageTemplate?: DefaultFiles;
  // What the type's seven capability primitives are named after: "blogposts"
  // generates edit_blogposts, edit_others_blogposts and the rest. Absent
  // inherits the core set, so two types that both omit it share one.
  capabilityType?: string;
  // Sidebar position, on the one scale core items and addon pages share.
  // Core types sit below every core item, so content leads the menu.
  adminMenuOrder?: number;
  // An icon value (NextPress/icons/iconValue). Absent shows a letter badge.
  adminMenuIcon?: string;
  owner: string;
}

// A tab in the page settings modal. Groups merge by name across addons, so two
// addons may both contribute to one tab.
export interface PageOptionGroupDeclaration {
  // A type name, or ALL_PAGE_TYPES for every one of them.
  pageType: string;
  name: string;
  label?: string;
  owner: string;
}

// One editable field on a page of this type. Intersected rather than extended:
// SettingField is a discriminated union, and extending it would collapse the
// discriminant.
export type PageOptionDeclaration = SettingField & {
  // A type name, or ALL_PAGE_TYPES for every one of them.
  pageType: string;
  // The group whose tab it renders in. Absent means the General tab, beside
  // title, slug and status.
  group?: string;
  owner: string;
};

// Distributes over the union rather than collapsing it: a bare Omit widens
// `type` across every member at once, leaving a shape that matches none.
export type OmitFromPageOption<K extends keyof PageOptionDeclaration> =
  PageOptionDeclaration extends infer Member
    ? Member extends PageOptionDeclaration
      ? Omit<Member, K>
      : never
    : never;

// Everything one addon contributes, as the registry holds it.
export interface AddonPageTypes {
  pageTypes: PageTypeDeclaration[];
  // Each type's layout, and its page template when it declares one.
  templates: TemplateDeclaration[];
  pageOptionGroups: PageOptionGroupDeclaration[];
  pageOptions: PageOptionDeclaration[];
}
