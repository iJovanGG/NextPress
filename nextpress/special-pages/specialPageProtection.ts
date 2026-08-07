import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { protectedPageMessage } from "./protectedPageMessage";
import { hasRegisteredDefault } from "./specialPageDefault";

// The page's special type, only while that type is registered.
export function registeredSpecialType(page: { specialType?: string }): string | undefined {
  if (page.specialType === undefined) return undefined;
  return nextpressRegistries.specialPages.get(page.specialType) ? page.specialType : undefined;
}

// The label of the page's special type, only while that type is registered.
export function registeredSpecialLabel(page: { specialType?: string }): string | undefined {
  if (page.specialType === undefined) return undefined;
  return nextpressRegistries.specialPages.get(page.specialType)?.label;
}

// The fixed URL of the page's special type, only while that type is registered.
export function registeredStaticRoute(page: { specialType?: string }): string | undefined {
  if (page.specialType === undefined) return undefined;
  return nextpressRegistries.specialPages.get(page.specialType)?.staticRoute;
}

// Whether the page's type has no registered default: the page must keep it until
// another page takes it.
export function keepsSpecialType(page: { specialType?: string }): boolean {
  const specialType = registeredSpecialType(page);
  return specialType !== undefined && !hasRegisteredDefault(specialType);
}

// The refusal text for a page that must stay published, if it is one.
export function protectedPageError(page: { specialType?: string }): string | undefined {
  if (!keepsSpecialType(page)) return undefined;
  return protectedPageMessage(registeredSpecialLabel(page)!);
}

// The refusal text for a slug or URL parent change of a page at a fixed URL.
export function fixedUrlLockError(page: { specialType?: string }): string | undefined {
  const label = registeredSpecialLabel(page);
  if (label === undefined) return undefined;
  return protectedPageError(page) ?? `This page is the ${label} page. Clear its special type first.`;
}

// What the builder shows of the page's special type, only while that type is registered.
export interface SpecialTypeView {
  specialType?: string;
  specialLabel?: string;
  fixedUrl?: string;
  keepsSpecialType?: boolean;
}

export function specialTypeView(page: { specialType?: string }): SpecialTypeView {
  const specialType = registeredSpecialType(page);
  if (specialType === undefined) return {};

  const fixedUrl = registeredStaticRoute(page);
  return {
    specialType,
    specialLabel: registeredSpecialLabel(page),
    ...(fixedUrl !== undefined && { fixedUrl }),
    keepsSpecialType: keepsSpecialType(page),
  };
}
