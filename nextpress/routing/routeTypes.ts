// What a route record's `target_type` column holds. A page type's name rides in
// the string after the prefix, so the record needs no second column for it.

const PAGE_TYPE_PREFIX = "pageType:";
const PAGE_TYPE_ROOT_PREFIX = "pageTypeRoot:";
const TAXONOMY_PREFIX = "taxonomy:";
const TAXONOMY_ROOT_PREFIX = "taxonomyRoot:";
const PAGE_TAX_PREFIX = "pageTax:";
const FALLBACK_PAGE_TAX_PREFIX = "fallbackPageTax:";

// A page of this type under its type root (core pages: at the root).
export function pageTargetType(pageType: string): string {
  return `${PAGE_TYPE_PREFIX}${pageType}`;
}

export function pageTypeRootTargetType(pageTypeName: string): string {
  return `${PAGE_TYPE_ROOT_PREFIX}${pageTypeName}`;
}

// A page of type T under a term of taxonomy X.
export function pageTaxTargetType(pageType: string, taxonomyName: string): string {
  return `${PAGE_TAX_PREFIX}${pageType}:${taxonomyName}`;
}

// The fallback record of a page under a term, live while X is inactive.
export function fallbackPageTaxTargetType(pageType: string, taxonomyName: string): string {
  return `${FALLBACK_PAGE_TAX_PREFIX}${pageType}:${taxonomyName}`;
}

// A taxonomy's root, whose url is the taxonomy slug.
export function taxonomyRootTargetType(taxonomyName: string): string {
  return `${TAXONOMY_ROOT_PREFIX}${taxonomyName}`;
}

// One term of a taxonomy, under the taxonomy's root.
export function taxonomyTargetType(taxonomyName: string): string {
  return `${TAXONOMY_PREFIX}${taxonomyName}`;
}

// The page type of a record that renders a page, or undefined for any other.
export function pageTypeOfTarget(targetType: string): string | undefined {
  if (targetType.startsWith(PAGE_TYPE_PREFIX)) {
    return targetType.slice(PAGE_TYPE_PREFIX.length);
  }
  for (const prefix of [PAGE_TAX_PREFIX, FALLBACK_PAGE_TAX_PREFIX]) {
    if (targetType.startsWith(prefix)) {
      return targetType.slice(prefix.length).split(":")[0];
    }
  }
  return undefined;
}

// The taxonomy of a root record, or undefined for any other.
export function taxonomyOfRootTarget(targetType: string): string | undefined {
  return targetType.startsWith(TAXONOMY_ROOT_PREFIX)
    ? targetType.slice(TAXONOMY_ROOT_PREFIX.length)
    : undefined;
}

// The taxonomy of a term record, or undefined for any other.
export function taxonomyOfTermTarget(targetType: string): string | undefined {
  return targetType.startsWith(TAXONOMY_PREFIX)
    ? targetType.slice(TAXONOMY_PREFIX.length)
    : undefined;
}

// A page type's root only holds a url segment; it never renders. A taxonomy's
// root and terms render an archive.
export function isSegmentOnlyTarget(targetType: string): boolean {
  return targetType.startsWith(PAGE_TYPE_ROOT_PREFIX);
}

// The "pageTax:{T}:" prefix, for a LIKE over one type's term-parented records.
export function pageTaxPrefix(pageType: string): string {
  return `${PAGE_TAX_PREFIX}${pageType}:`;
}

// The "fallbackPageTax:{T}:" prefix, for the registry's per-type lookup.
export function fallbackPageTaxPrefix(pageType: string): string {
  return `${FALLBACK_PAGE_TAX_PREFIX}${pageType}:`;
}
