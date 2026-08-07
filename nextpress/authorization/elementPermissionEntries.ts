import { elementAddon } from "NextPress/addon-runtime/elementIds";
import { CORE_KEY } from "NextPress/addons/types";
import { effectiveAllowsElement, type ElementRoleOverride } from "./roleRegistry";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface ElementPermissionEntry {
  id: string;
  label: string;
  addon: string;
  allowed: boolean;
}

// One entry per registered element with the role's effective state, computed
// from the overrides passed in. Core first, as in the builder's elements panel,
// then addon, then label.
export function elementPermissionEntries(role: string, stored: ElementRoleOverride[]): ElementPermissionEntry[] {
  const byElement = new Map(stored.map((override) => [override.elementId, override]));

  return nextpressRegistries.elements
    .values()
    .map((element) => ({
      id: element.id,
      label: element.label ?? element.name,
      addon: elementAddon(element.id) ?? CORE_KEY,
      allowed: effectiveAllowsElement(role, byElement.get(element.id), element.requiredRoles),
    }))
    .sort(
      (a, b) =>
        Number(b.addon === CORE_KEY) - Number(a.addon === CORE_KEY) ||
        a.addon.localeCompare(b.addon) ||
        a.label.localeCompare(b.label)
    );
}
