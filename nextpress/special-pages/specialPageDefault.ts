import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { SpecialPageDefault } from "./loadSpecialPageDefault";

// The theme's default for the type, else the declaring addon's. Undefined for a
// type that no addon registers.
export function specialPageDefault(name: string): SpecialPageDefault | undefined {
  const declared = nextpressRegistries.specialPages.get(name);
  if (!declared) return undefined;

  const themeTree = nextpressRegistries.theme.specialPageDefault(name);
  if (themeTree) return { label: declared.label, ...themeTree };
  return nextpressRegistries.specialPages.registeredDefault(name);
}

// Only the declaring addon's default counts: a later theme may give none.
export function hasRegisteredDefault(name: string): boolean {
  return nextpressRegistries.specialPages.registeredDefault(name) !== undefined;
}
