import type { SettingField } from "NextPress/page-builder/element-settings/settingsTypes";
import type { DefaultFiles } from "NextPress/registries/types/defaultFiles";

// A taxonomy classifies pages: named terms (records of the terms table) that
// pages of the listed types can belong to.

// A term option naming this targets every taxonomy, including ones declared
// after it.
export const ALL_TAXONOMIES = "*";

// A term's option values by option key, kept in terms.term_options. Keys are
// global, so an addon prefixes its own, e.g. "blog:color".
export type TermOptionValues = Record<string, unknown>;

// One editable field on a term. Intersected rather than extended, as
// PageOptionDeclaration is: SettingField is a discriminated union.
export type TermOptionDeclaration = SettingField & {
  // A taxonomy name, or ALL_TAXONOMIES for every one of them.
  taxonomy: string;
  owner: string;
  // The heading of the box that holds the option. None means the "General" box.
  category?: string;
  // A taxonomy that is not routable has no archive, so it skips the option.
  routableOnly?: boolean;
};

// Distributes over the union, as OmitFromPageOption does.
export type OmitFromTermOption<K extends keyof TermOptionDeclaration> =
  TermOptionDeclaration extends infer Member
    ? Member extends TermOptionDeclaration
      ? Omit<Member, K>
      : never
    : never;

export type TaxonomyCapabilityKey = "manage" | "edit" | "delete" | "assign";

export interface TaxonomyDeclaration {
  name: string;
  label?: string;
  pluralLabel?: string;
  // Every term has a route at {slug}/{term slug}. A routable taxonomy's terms
  // show up in the menu editor and can be a page's url parent.
  routable?: boolean;
  slug: string;
  // Kept as declared, even a type that is not registered (yet).
  pageTypes: string[];
  // The layout of the taxonomy's archive pages, like a page type's `layout`. A taxonomy
  // that is not routable has no archive, so a declaration on it is ignored.
  archiveLayout?: DefaultFiles;
  adminMenuOrder?: number;
  // Used only when the taxonomy gets its own top-level entry.
  adminMenuIcon?: string;
  // The compile fills a missing key with manage_terms.
  capabilities?: Partial<Record<TaxonomyCapabilityKey, string>>;
}

export interface RegisteredTaxonomy
  extends Omit<TaxonomyDeclaration, "capabilities" | "routable" | "archiveLayout"> {
  owner: string;
  routable: boolean;
  capabilities: Record<TaxonomyCapabilityKey, string>;
}
