import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface RegisteredItem {
  name: string;
  label: string;
  owner: string;
}

export function listPageTypes(): RegisteredItem[] {
  return nextpressRegistries.pageTypes
    .declared()
    .map(({ name, label, owner }) => ({ name, label: label ?? name, owner }));
}

export function listTaxonomies(): RegisteredItem[] {
  return nextpressRegistries.taxonomies
    .values()
    .map(({ name, label, owner }) => ({ name, label: label ?? name, owner }));
}
