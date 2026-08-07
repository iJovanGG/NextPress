import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type {
  AdminMenuPageDecl,
  AdminMenuRegistry,
  AdminMenuSubPageDecl,
} from "NextPress/admin-menu/adminMenuRegistry";
import type { TaxonomyRegistry } from "NextPress/taxonomies/taxonomyRegistry";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import { isValidSlug } from "NextPress/guards/pageTypeGuards";
import {
  DEFAULT_CAPABILITY_TYPE,
  capabilityName,
} from "NextPress/authorization/capabilityNames.mjs";
import { ALL_PAGE_TYPES } from "NextPress/registries/types/pageTypes";
import {
  LAYOUT,
  PAGE,
  type LayoutDeclaration,
  type PageTemplateDeclaration,
  type TemplateDeclaration,
  type TemplateType,
} from "NextPress/registries/types/templates";
import { loadDefaultContent, loadDefaultTree } from "NextPress/addons/defaultFiles";
import type {
  AddonPageTypes,
  PageOptionDeclaration,
  PageTypeDeclaration,
} from "NextPress/registries/types/pageTypes";
import { repeaterProblem } from "NextPress/page-builder/element-settings/settingsTypes";
import { forbiddenSlugs } from "NextPress/helpers/forbiddenSlugs";
import type { SpecialPageRegistry } from "NextPress/special-pages/specialPageRegistry";

// Below every core item, so content leads the menu as it always has.
const DEFAULT_PAGE_TYPE_ORDER = 10;

// A type's menu key, and what an addon names to hang a subPage off it. Every
// generated screen lives under /cpanel/pages, which is already reserved
// against plugins, so no type name can shadow a core route.
export function pageTypeMenuKey(typeName: string): string {
  return `pages:${typeName}`;
}

// Distinct from the addon's own menu owner, so its pages and its page types
// register independently and neither overwrites the other.
function pageTypeMenuOwner(addonKey: string): string {
  return `pageTypes:${addonKey}`;
}

// One tab, with the fields every addon contributed to it.
export interface ResolvedPageOptionGroup {
  name: string;
  label: string;
  fields: PageOptionDeclaration[];
}

export interface ResolvedPageOptions {
  // Rendered beside title, slug and status rather than in a tab.
  ungrouped: PageOptionDeclaration[];
  groups: ResolvedPageOptionGroup[];
}

const EMPTY: AddonPageTypes = { pageTypes: [], templates: [], pageOptionGroups: [], pageOptions: [] };

// The options without a bad repeater. A bad one is logged and dropped; page
// options merge across addons by design, so this does not also check a
// repeater's key against other options, unlike the element registry.
function checkedOptions(owner: string, options: PageOptionDeclaration[]): PageOptionDeclaration[] {
  return options.filter((option) => {
    if (option.type !== "repeater") return true;
    const problem = repeaterProblem(option);
    if (problem) console.warn(`[nextpress] page option "${option.key}" of "${owner}": ${problem} -- option dropped`);
    return !problem;
  });
}

function templateDeclarations(addon: ActivatedAddon): TemplateDeclaration[] {
  const { key: owner, name: source, manifest } = addon;

  return (manifest.pageTypes ?? []).flatMap((pageType) => {
    const layout: LayoutDeclaration = {
      pageType: pageType.name,
      type: LAYOUT,
      owner,
      source,
      loadedDefault: loadDefaultTree(addon, `${pageType.name} layout`, pageType.layout),
    };
    if (!pageType.pageTemplate) return [layout];

    const page: PageTemplateDeclaration = {
      pageType: pageType.name,
      type: PAGE,
      owner,
      source,
      loadedDefault: loadDefaultContent(addon, `${pageType.name} page template`, pageType.pageTemplate),
    };
    return [layout, page];
  });
}

export class PageTypeRegistry implements AddonRegistry {
  private byAddon = new AddonKeyedMap<AddonPageTypes>();

  // Taxonomies as a getter: the two registries each need the other.
  constructor(
    private readonly adminMenu: AdminMenuRegistry,
    private readonly taxonomies: () => TaxonomyRegistry,
    private readonly specialPages: SpecialPageRegistry
  ) {}

  // Type names are a global primary key, as template names are, and a page record
  // references one by name. Groups and options are not checked: merging across
  // addons is the design.
  findConflicts(addon: ActivatedAddon): string[] {
    const conflicts: string[] = [];
    const declaredSlugs = new Set<string>();
    const forbidden = forbiddenSlugs(this.specialPages.staticRouteSlugs());

    for (const pageType of addon.manifest.pageTypes ?? []) {
      // Reserved: it is how an option says "every type", so a type answering to
      // it could never be addressed on its own.
      if (pageType.name === ALL_PAGE_TYPES) {
        conflicts.push(`page type "${ALL_PAGE_TYPES}" is reserved -- it targets every type`);
        continue;
      }

      const owner = this.owner(pageType.name);
      if (owner && owner !== addon.key) {
        conflicts.push(`page type "${pageType.name}" is already registered by "${owner}"`);
      }

      // The slug is the type's root route segment, so it must be one segment
      // and answer to one type. Taxonomy slugs share the namespace.
      const slug = pageType.slug;
      if (slug === undefined || !isValidSlug(slug)) {
        conflicts.push(
          `page type "${pageType.name}" needs a slug of letters, digits, "-" or "_"`
        );
        continue;
      }

      const slugOwner = this.findBySlug(slug)?.owner;
      const taxonomySlugOwner = this.taxonomies().findBySlug(slug)?.owner;
      if (
        declaredSlugs.has(slug) ||
        (slugOwner && slugOwner !== addon.key) ||
        (taxonomySlugOwner && taxonomySlugOwner !== addon.key)
      ) {
        conflicts.push(`page type slug "${slug}" is already taken`);
      }
      if (forbidden.has(slug)) conflicts.push(`page type slug "${slug}" is reserved`);
      declaredSlugs.add(slug);
    }

    return conflicts;
  }

  register(addon: ActivatedAddon): void {
    const owner = addon.key;
    const { manifest } = addon;

    this.byAddon.set(owner, owner, {
      // The nested arrays are an authoring shape the compile step flattens, so a
      // compiled manifest has none. Stripped anyway: manifests are read off disk
      // permissively, and a stale one must not reach the registry nested.
      pageTypes: (manifest.pageTypes ?? []).map(
        ({ pageOptionGroups: _groups, pageOptions: _options, ...pageType }) => ({
          ...pageType,
          owner,
        })
      ),
      templates: templateDeclarations(addon),
      pageOptionGroups: (manifest.pageOptionGroups ?? []).map(
        ({ options: _options, ...group }) => ({ ...group, owner })
      ),
      pageOptions: checkedOptions(owner, (manifest.pageOptions ?? []).map((option) => ({ ...option, owner }))),
    });
    this.syncMenu(owner);
  }

  unregisterAddon(addonKey: string): void {
    this.byAddon.deleteAddon(addonKey);
    this.adminMenu.removeOwner(pageTypeMenuOwner(addonKey));
  }

  template(pageType: string, type: TemplateType): TemplateDeclaration | undefined {
    return this.templates().find((template) => template.pageType === pageType && template.type === type);
  }

  layout(pageType: string): LayoutDeclaration | undefined {
    const isLayout = (template: TemplateDeclaration): template is LayoutDeclaration =>
      template.pageType === pageType && template.type === LAYOUT;
    return this.templates().find(isLayout);
  }

  pageTemplate(pageType: string): PageTemplateDeclaration | undefined {
    const isPageTemplate = (template: TemplateDeclaration): template is PageTemplateDeclaration =>
      template.pageType === pageType && template.type === PAGE;
    return this.templates().find(isPageTemplate);
  }

  templates(): TemplateDeclaration[] {
    return this.byAddon.values().flatMap((entry) => entry.templates);
  }

  // Every source with at least one template, for the templates list's filter.
  templateSources(): string[] {
    return [...new Set(this.templates().map((template) => template.source))].sort();
  }

  declared(): PageTypeDeclaration[] {
    return this.byAddon.values().flatMap((entry) => entry.pageTypes);
  }

  get(name: string): PageTypeDeclaration | undefined {
    return this.declared().find((pageType) => pageType.name === name);
  }

  findBySlug(slug: string): PageTypeDeclaration | undefined {
    return this.declared().find((pageType) => pageType.slug === slug);
  }

  owner(name: string): string | undefined {
    return this.get(name)?.owner;
  }

  ownedBy(addonKey: string): AddonPageTypes {
    return this.byAddon.get(addonKey) ?? EMPTY;
  }

  // What a type's seven capabilities are named after. A type declaring none
  // inherits the core set.
  capabilityTypeOf(name: string): string {
    return this.get(name)?.capabilityType ?? DEFAULT_CAPABILITY_TYPE;
  }

  // The public path a page is served at: its type's prefix, then its own slug.
  pagePath(pageType: string, slug: string): string {
    const prefix = this.get(pageType)?.slug;
    return prefix ? `${prefix}/${slug}` : slug;
  }

  // Groups merge by name: two addons contributing to one tab is the normal case,
  // so the declarations are filtered and merged rather than found. The first
  // label wins, since an extending addon should not rename someone else's tab.
  optionsFor(typeName: string): ResolvedPageOptions {
    const entries = this.byAddon.values();

    // "*" applies to every type, so a field every page needs is declared once
    // rather than repeated per type -- and reaches types declared after it.
    const targets = (declared: string) =>
      declared === typeName || declared === ALL_PAGE_TYPES;

    const options = entries
      .flatMap((entry) => entry.pageOptions)
      .filter((option) => targets(option.pageType));

    const declaredGroups = entries
      .flatMap((entry) => entry.pageOptionGroups)
      .filter((group) => targets(group.pageType));

    const groups: ResolvedPageOptionGroup[] = [];

    for (const group of declaredGroups) {
      if (groups.some((resolved) => resolved.name === group.name)) continue;
      groups.push({
        name: group.name,
        label: group.label ?? group.name,
        fields: options.filter((option) => option.group === group.name),
      });
    }

    // A group name no addon declares cannot be a tab, so its fields would be
    // unreachable. They fall back to General rather than vanishing.
    const grouped = new Set(groups.map((group) => group.name));

    return {
      ungrouped: options.filter(
        (option) => option.group === undefined || !grouped.has(option.group)
      ),
      groups: groups.filter((group) => group.fields.length > 0),
    };
  }

  private syncMenu(addonKey: string): void {
    const pages: AdminMenuPageDecl[] = [];
    const subPages: AdminMenuSubPageDecl[] = [];

    for (const pageType of this.ownedBy(addonKey).pageTypes) {
      const label = pageType.pluralLabel ?? pageType.label ?? pageType.name;
      // Opening a type's screens is the edit primitive, so that is what the
      // menu filters on and what each entry carries.
      const capability = capabilityName("edit", this.capabilityTypeOf(pageType.name));
      const key = pageTypeMenuKey(pageType.name);

      pages.push({
        key,
        label,
        href: `/cpanel/pages/${pageType.name}`,
        order: pageType.adminMenuOrder ?? DEFAULT_PAGE_TYPE_ORDER,
        capability,
        icon: pageType.adminMenuIcon,
      });
      subPages.push(
        {
          parentKey: key,
          label: `All ${label}`,
          href: `/cpanel/pages/${pageType.name}`,
          order: 10,
          capability,
        },
        {
          parentKey: key,
          label: "Add New",
          href: `/cpanel/page/builder?type=${pageType.name}`,
          order: 20,
          capability,
        }
      );
    }

    this.adminMenu.addPages(pageTypeMenuOwner(addonKey), pages, subPages);
  }
}
