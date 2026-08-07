import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { TermOptionValues } from "NextPress/registries/types/taxonomies";
import { getSiteOption, updateSiteOption } from "NextPress/site-options/siteOptionsCache";
import { declaredOptionValues, mergeDeclaredOptions, TermOptionError } from "./termOptionValues";

export type SaveTaxonomyOptionsResult = { ok: true } | { ok: false; error: string };

export function taxonomySettingsKey(taxonomyName: string): string {
  return `taxonomySettings:${taxonomyName}`;
}

// What the settings page last saved, as saved: no defaults, no conditions applied.
export async function getStoredTaxonomyOptions(taxonomyName: string): Promise<TermOptionValues> {
  return getSiteOption<TermOptionValues>(taxonomySettingsKey(taxonomyName), {});
}

// The settings of the taxonomy itself that its addons read: the declared options
// that their condition shows, over their defaults.
export async function getTaxonomyOptions(taxonomyName: string): Promise<TermOptionValues> {
  const declared = nextpressRegistries.taxonomies.taxonomyOptionsFor(taxonomyName);
  return declaredOptionValues(declared, await getStoredTaxonomyOptions(taxonomyName));
}

// Nothing is written when any value is invalid.
export async function saveTaxonomyOptions(
  taxonomyName: string,
  submitted: TermOptionValues
): Promise<SaveTaxonomyOptionsResult> {
  const declared = nextpressRegistries.taxonomies.taxonomyOptionsFor(taxonomyName);

  try {
    const merged = mergeDeclaredOptions(declared, await getStoredTaxonomyOptions(taxonomyName), submitted);
    await updateSiteOption(taxonomySettingsKey(taxonomyName), merged);
  } catch (error) {
    if (error instanceof TermOptionError) return { ok: false, error: error.message };
    throw error;
  }

  return { ok: true };
}
