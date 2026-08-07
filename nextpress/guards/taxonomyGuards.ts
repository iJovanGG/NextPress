import { currentUserCan } from "NextPress/authorization/capabilities";
import type {
  TaxonomyCapabilityKey,
  RegisteredTaxonomy,
} from "NextPress/registries/types/taxonomies";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The taxonomy, when it is registered and the current user holds the capability
// its `key` names. manage covers the list and Add New, edit an existing
// term, delete a delete.
export async function allowedTaxonomy(
  taxonomyName: string,
  key: TaxonomyCapabilityKey
): Promise<RegisteredTaxonomy | undefined> {
  const taxonomy = nextpressRegistries.taxonomies.get(taxonomyName);
  if (!taxonomy) return undefined;
  return (await currentUserCan(taxonomy.capabilities[key])) ? taxonomy : undefined;
}
