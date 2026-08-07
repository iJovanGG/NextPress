import type { RegisteredTaxonomy } from "NextPress/registries/types/taxonomies";
import type { PageTypeRegistry } from "NextPress/page-types/pageTypeRegistry";
import type { TaxonomyRegistry } from "NextPress/taxonomies/taxonomyRegistry";
import {
  fallbackPageTaxPrefix,
  fallbackPageTaxTargetType,
  pageTargetType,
  pageTaxPrefix,
  pageTaxTargetType,
  pageTypeRootTargetType,
  taxonomyRootTargetType,
  taxonomyTargetType,
} from "./routeTypes";

export interface AffectedTargetTypes {
  pageTypes: string[];
  taxonomies: Pick<RegisteredTaxonomy, "name" | "routable" | "pageTypes">[];
}

// Whether each route target type is live. A type missing from the map counts
// as inactive.
export class TargetTypeRegistry {
  private status = new Map<string, boolean>();

  constructor(
    private readonly pageTypes: PageTypeRegistry,
    private readonly taxonomies: TaxonomyRegistry
  ) {}

  isActive(targetType: string): boolean {
    return this.status.get(targetType) === true;
  }

  // Every live target type, for a query that filters in the database.
  active(): string[] {
    return [...this.status].filter(([, active]) => active).map(([targetType]) => targetType);
  }

  // Recomputes the statuses the changed page types and taxonomies touch, from
  // the registries as they are now. Pass a removed taxonomy's declaration, since
  // the registry no longer holds it. Returns whether any status changed.
  //
  // A page of type T under a term of taxonomy X:
  //
  //   T registered | X registered | pageTax:T:X | fallbackPageTax:T:X
  //   yes          | yes          | active      | inactive
  //   yes          | no           | inactive    | active
  //   no           | either       | inactive    | inactive
  sync(affected: AffectedTargetTypes): boolean {
    let changed = false;
    const put = (targetType: string, active: boolean) => {
      if (this.status.get(targetType) !== active) changed = true;
      this.status.set(targetType, active);
    };
    const putPageTax = (pageType: string, taxonomyName: string) => {
      const typeActive = this.pageTypes.get(pageType) !== undefined;
      const taxonomyActive = this.taxonomies.get(taxonomyName) !== undefined;
      put(pageTaxTargetType(pageType, taxonomyName), typeActive && taxonomyActive);
      put(fallbackPageTaxTargetType(pageType, taxonomyName), typeActive && !taxonomyActive);
    };

    for (const pageType of affected.pageTypes) {
      const active = this.pageTypes.get(pageType) !== undefined;
      put(pageTargetType(pageType), active);
      put(pageTypeRootTargetType(pageType), active);
      // The pairs already mapped cover taxonomies that are gone since.
      const prefix = pageTaxPrefix(pageType);
      const taxonomyNames = new Set([
        ...this.taxonomies
          .values()
          .filter((taxonomy) => taxonomy.routable && taxonomy.pageTypes.includes(pageType))
          .map((taxonomy) => taxonomy.name),
        ...[...this.status.keys()]
          .filter((targetType) => targetType.startsWith(prefix))
          .map((targetType) => targetType.slice(prefix.length)),
      ]);
      for (const taxonomyName of taxonomyNames) putPageTax(pageType, taxonomyName);
    }

    for (const taxonomy of affected.taxonomies) {
      const active = this.taxonomies.get(taxonomy.name) !== undefined;
      put(taxonomyTargetType(taxonomy.name), active);
      put(taxonomyRootTargetType(taxonomy.name), active);
      if (!taxonomy.routable) continue;
      for (const pageType of taxonomy.pageTypes) putPageTax(pageType, taxonomy.name);
    }

    return changed;
  }

  // The active types a page of this type can be stored under, for the menu
  // editor's page groups.
  activeForPageType(pageType: string): string[] {
    const prefixes = [pageTaxPrefix(pageType), fallbackPageTaxPrefix(pageType)];
    return [...this.status]
      .filter(
        ([targetType, active]) =>
          active &&
          (targetType === pageTargetType(pageType) ||
            prefixes.some((prefix) => targetType.startsWith(prefix)))
      )
      .map(([targetType]) => targetType);
  }
}
