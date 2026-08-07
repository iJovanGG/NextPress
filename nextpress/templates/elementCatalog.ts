import { pageElements } from "NextPress/page-builder/pageElements";
import { elementAddon } from "NextPress/addon-runtime/elementIds";

export interface CatalogElement {
  id: string;
  label: string;
}

export interface CatalogGroup {
  addon: string;
  elements: CatalogElement[];
}

// Every element the builder can offer, core included.
export function elementCatalog(): CatalogElement[] {
  return pageElements().map(([id, config]) => ({
    id,
    label: config.label ?? id,
  }));
}

export function groupedElementCatalog(): CatalogGroup[] {
  const groups = new Map<string, CatalogElement[]>();

  for (const element of elementCatalog()) {
    const addon = elementAddon(element.id) ?? "core";
    const list = groups.get(addon);
    if (list) list.push(element);
    else groups.set(addon, [element]);
  }

  return [...groups]
    .map(([addon, elements]) => ({
      addon,
      elements: elements.sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .sort((a, b) => a.addon.localeCompare(b.addon));
}
