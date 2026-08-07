import type {
  AdminMenuPageDecl,
  AdminMenuRegistry,
  AdminMenuSubPageDecl,
} from "NextPress/admin-menu/adminMenuRegistry";
import { isValidSlug } from "NextPress/guards/pageTypeGuards";
import {
  pageTypeMenuKey,
  type PageTypeRegistry,
} from "NextPress/page-types/pageTypeRegistry";
import { loadDefaultTree } from "NextPress/addons/defaultFiles";
import type { DefaultFiles } from "NextPress/registries/types/defaultFiles";
import { CORE_ARCHIVE, type ArchiveLayoutDeclaration } from "NextPress/registries/types/templates";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import { forbiddenSlugs } from "NextPress/helpers/forbiddenSlugs";
import type { SpecialPageRegistry } from "NextPress/special-pages/specialPageRegistry";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import { repeaterProblem } from "NextPress/page-builder/element-settings/settingsTypes";
import {
  ALL_TAXONOMIES,
  type TaxonomyDeclaration,
  type RegisteredTaxonomy,
  type TermOptionDeclaration,
} from "NextPress/registries/types/taxonomies";

// A bad repeater is logged and dropped, as for a page option.
function isUsable(option: TermOptionDeclaration): boolean {
  if (option.type !== "repeater") return true;
  const problem = repeaterProblem(option);
  if (problem) console.warn(`[nextpress] option "${option.key}" of "${option.owner}": ${problem} -- option dropped`);
  return !problem;
}

// After the page types (10), before core's items (20+).
const DEFAULT_TAXONOMY_ORDER = 15;

// After a type's "All X" (10) and "Add New" (20).
const PAGE_TYPE_SUB_PAGE_ORDER = 30;

// Distinct from the addon's own menu owner and its page types', so each
// registers without overwriting the others.
function taxonomyMenuOwner(addonKey: string): string {
  return `taxonomies:${addonKey}`;
}

export function taxonomyLabel(
  taxonomy: Pick<TaxonomyDeclaration, "name" | "label" | "pluralLabel">
): string {
  return taxonomy.pluralLabel ?? taxonomy.label ?? taxonomy.name;
}

export function taxonomyHref(taxonomyName: string): string {
  return `/cpanel/taxonomies/${taxonomyName}`;
}

// The declarations themselves, before any registry is consulted.
function declarationProblems(declared: TaxonomyDeclaration[]): string[] {
  const failures: string[] = [];
  const seenNames = new Set<string>();
  const seenSlugs = new Set<string>();

  for (const taxonomy of declared) {
    if (typeof taxonomy?.name !== "string" || !isValidSlug(taxonomy.name)) {
      failures.push("taxonomy needs a name of letters, digits, \"-\" or \"_\"");
      continue;
    }
    if (seenNames.has(taxonomy.name)) failures.push(`duplicate taxonomy: ${taxonomy.name}`);
    seenNames.add(taxonomy.name);

    if (!Array.isArray(taxonomy.pageTypes) || taxonomy.pageTypes.some((type) => typeof type !== "string")) {
      failures.push(`taxonomy "${taxonomy.name}": pageTypes must be an array of page type names`);
    }

    if (typeof taxonomy.slug !== "string" || !isValidSlug(taxonomy.slug)) {
      failures.push(`taxonomy "${taxonomy.name}" needs a slug of letters, digits, "-" or "_"`);
      continue;
    }
    if (seenSlugs.has(taxonomy.slug)) failures.push(`duplicate taxonomy slug: ${taxonomy.slug}`);
    seenSlugs.add(taxonomy.slug);
  }

  return failures;
}

export class TaxonomyRegistry implements AddonRegistry {
  private taxonomies = new AddonKeyedMap<RegisteredTaxonomy>();
  private termOptions = new AddonKeyedMap<TermOptionDeclaration>();
  private taxonomyOptions = new AddonKeyedMap<TermOptionDeclaration>();
  private archiveLayouts = new AddonKeyedMap<ArchiveLayoutDeclaration>();

  constructor(
    private readonly adminMenu: AdminMenuRegistry,
    private readonly pageTypes: PageTypeRegistry,
    private readonly specialPages: SpecialPageRegistry
  ) {}

  findConflicts(addon: ActivatedAddon): string[] {
    const declared = addon.manifest.taxonomies ?? [];
    const conflicts = declarationProblems(declared);

    // A taxonomy's slug is a root segment too, so it shares the page type
    // slugs' namespace, the addon's own types included.
    const ownTypeSlugs = new Set(
      (addon.manifest.pageTypes ?? []).map((pageType) => pageType.slug)
    );
    const forbidden = forbiddenSlugs(this.specialPages.staticRouteSlugs());

    for (const taxonomy of declared) {
      const held = this.taxonomies.get(taxonomy?.name);
      if (held && held.owner !== addon.key) {
        conflicts.push(`taxonomy "${taxonomy.name}" is already registered`);
      }

      if (typeof taxonomy?.slug !== "string") continue;
      const typeOwner = this.pageTypes.findBySlug(taxonomy.slug)?.owner;
      const taxonomyOwner = this.findBySlug(taxonomy.slug)?.owner;
      if (
        ownTypeSlugs.has(taxonomy.slug) ||
        (typeOwner && typeOwner !== addon.key) ||
        (taxonomyOwner && taxonomyOwner !== addon.key)
      ) {
        conflicts.push(`taxonomy slug "${taxonomy.slug}" is already taken`);
      }
      if (forbidden.has(taxonomy.slug)) conflicts.push(`taxonomy slug "${taxonomy.slug}" is reserved`);
    }

    return conflicts;
  }

  // Expects declarations findConflicts accepted, with every capability key
  // filled by the compile.
  register(addon: ActivatedAddon): void {
    const owner = addon.key;

    for (const taxonomy of addon.manifest.taxonomies ?? []) {
      for (const pageType of taxonomy.pageTypes) {
        if (!this.pageTypes.get(pageType)) {
          console.warn(
            `[nextpress] taxonomy "${taxonomy.name}" lists page type "${pageType}", which is not registered`
          );
        }
      }

      // Nested options are an authoring shape the compile step flattens; a
      // stale manifest must not reach the registry nested.
      const { termOptions: _nested, taxonomyOptions: _nestedTaxonomy, archiveLayout, ...declared } = taxonomy;
      this.taxonomies.set(owner, taxonomy.name, {
        ...declared,
        owner,
        routable: taxonomy.routable === true,
        capabilities: taxonomy.capabilities as RegisteredTaxonomy["capabilities"],
      });

      this.registerArchiveLayout(addon, taxonomy, archiveLayout);
    }

    for (const option of addon.manifest.termOptions ?? []) {
      const declaration = { ...option, owner } as TermOptionDeclaration;
      if (!isUsable(declaration)) continue;
      this.termOptions.set(owner, `${owner}:${option.taxonomy}:${option.key}`, declaration);
    }

    for (const option of addon.manifest.taxonomyOptions ?? []) {
      const declaration = { ...option, owner } as TermOptionDeclaration;
      if (!isUsable(declaration)) continue;
      this.taxonomyOptions.set(owner, `${owner}:${option.taxonomy}:${option.key}`, declaration);
    }

    if (addon.manifest.coreArchiveLayout) {
      this.archiveLayouts.set(owner, CORE_ARCHIVE, {
        taxonomy: CORE_ARCHIVE,
        owner,
        source: addon.name,
        loadedDefault: loadDefaultTree(addon, "core archive layout", addon.manifest.coreArchiveLayout),
      });
    }

    this.syncMenu(owner);
  }

  // Every routable taxonomy has an archive layout entry, with a default when it declares one.
  // A taxonomy that is not routable has no archive, so a declared layout is dropped.
  private registerArchiveLayout(
    addon: ActivatedAddon,
    taxonomy: Pick<TaxonomyDeclaration, "name" | "routable">,
    files: DefaultFiles | undefined
  ): void {
    if (taxonomy.routable !== true) {
      if (files) {
        console.warn(
          `[nextpress] taxonomy "${taxonomy.name}" declares an archive layout but is not routable -- archive layout ignored`
        );
      }
      return;
    }

    this.archiveLayouts.set(addon.key, taxonomy.name, {
      taxonomy: taxonomy.name,
      owner: addon.key,
      source: addon.name,
      loadedDefault: loadDefaultTree(addon, `${taxonomy.name} archive layout`, files),
    });
  }

  unregisterAddon(addonKey: string): void {
    this.archiveLayouts.deleteAddon(addonKey);
    this.taxonomies.deleteAddon(addonKey);
    this.termOptions.deleteAddon(addonKey);
    this.taxonomyOptions.deleteAddon(addonKey);
    this.adminMenu.removeOwner(taxonomyMenuOwner(addonKey));
  }

  get(name: string): RegisteredTaxonomy | undefined {
    return this.taxonomies.get(name);
  }

  // Only a routable taxonomy has an archive. Undefined for no name, an unknown one or one that is not routable.
  getRoutable(name: string | undefined): RegisteredTaxonomy | undefined {
    const taxonomy = name === undefined ? undefined : this.taxonomies.get(name);
    return taxonomy?.routable ? taxonomy : undefined;
  }

  // The archive layout of a taxonomy, or of core under CORE_ARCHIVE.
  archiveLayout(name: string): ArchiveLayoutDeclaration | undefined {
    return this.archiveLayouts.get(name);
  }

  archiveLayoutEntries(): ArchiveLayoutDeclaration[] {
    return this.archiveLayouts.values();
  }

  values(): RegisteredTaxonomy[] {
    return this.taxonomies.values();
  }

  // A taxonomy's slug is a root url segment, as a page type's is.
  findBySlug(slug: string): RegisteredTaxonomy | undefined {
    return this.values().find((taxonomy) => taxonomy.slug === slug);
  }

  // The taxonomy's own term options and those declared for every taxonomy.
  optionsFor(taxonomyName: string): TermOptionDeclaration[] {
    return this.applicableOptions(this.termOptions, taxonomyName);
  }

  // Same, for the options of the taxonomy itself, such as its root's title.
  taxonomyOptionsFor(taxonomyName: string): TermOptionDeclaration[] {
    return this.applicableOptions(this.taxonomyOptions, taxonomyName);
  }

  private applicableOptions(
    declared: AddonKeyedMap<TermOptionDeclaration>,
    taxonomyName: string
  ): TermOptionDeclaration[] {
    const routable = this.taxonomies.get(taxonomyName)?.routable === true;

    return declared.values().filter((option) => {
      if (option.routableOnly && !routable) return false;
      return option.taxonomy === taxonomyName || option.taxonomy === ALL_TAXONOMIES;
    });
  }

  forPageType(pageType: string): RegisteredTaxonomy[] {
    return this.values().filter((taxonomy) => taxonomy.pageTypes.includes(pageType));
  }

  ownedBy(addonKey: string): RegisteredTaxonomy[] {
    return this.taxonomies.valuesFor(addonKey);
  }

  // A taxonomy of one page type sits under that type's item; one of several
  // gets its own. A type that is not registered yet leaves the sub page an
  // orphan, which the admin menu adopts when the type arrives.
  private syncMenu(addonKey: string): void {
    const pages: AdminMenuPageDecl[] = [];
    const subPages: AdminMenuSubPageDecl[] = [];

    for (const taxonomy of this.ownedBy(addonKey)) {
      const label = taxonomyLabel(taxonomy);
      const href = taxonomyHref(taxonomy.name);
      const capability = taxonomy.capabilities.manage;

      if (taxonomy.pageTypes.length === 1) {
        subPages.push({
          parentKey: pageTypeMenuKey(taxonomy.pageTypes[0]),
          label,
          href,
          order: PAGE_TYPE_SUB_PAGE_ORDER,
          capability,
        });
        continue;
      }

      const key = `taxonomies:${taxonomy.name}`;
      pages.push({
        key,
        label,
        href,
        order: taxonomy.adminMenuOrder ?? DEFAULT_TAXONOMY_ORDER,
        capability,
        icon: taxonomy.adminMenuIcon,
      });
      subPages.push(
        { parentKey: key, label: `All ${label}`, href, order: 10, capability },
        { parentKey: key, label: "Add New", href: `${href}/new`, order: 20, capability }
      );
    }

    this.adminMenu.addPages(taxonomyMenuOwner(addonKey), pages, subPages);
  }
}
