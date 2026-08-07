import { CORE_KEY } from "NextPress/addons/types";

// Every element id is "<addon>:<element>", so two addons can ship an element
// of the same name. Core elements use the reserved "core" addon.

// Lowercase throughout, so an id matches the ids that saved pages hold.
export function elementId(addonName: string, elementName: string): string {
  return `${addonName}:${elementName}`.toLowerCase();
}

export function coreElementId(elementName: string): string {
  return elementId(CORE_KEY, elementName);
}

// The addon half, for attributing an element to the addon that shipped it.
export function elementAddon(id: string): string | undefined {
  const at = id.indexOf(":");
  return at === -1 ? undefined : id.slice(0, at);
}
