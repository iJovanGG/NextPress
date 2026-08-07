"use server";

import { revalidatePath } from "next/cache";
import { findCanonicalRoute } from "NextPress/db/queries/routes";
import { allowedTaxonomy } from "NextPress/guards/taxonomyGuards";
import { loadOptions } from "NextPress/page-builder/registry/optionsLoader";
import type { SettingOption } from "NextPress/page-builder/element-settings/settingsTypes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { TermOptionValues } from "NextPress/registries/types/taxonomies";
import { taxonomyRootTargetType } from "NextPress/routing/routeTypes";
import { taxonomyHref } from "NextPress/taxonomies/taxonomyRegistry";
import { saveTaxonomyOptions, type SaveTaxonomyOptionsResult } from "NextPress/taxonomies/taxonomyOptionValues";

export async function saveTaxonomySettingsAction(
  taxonomyName: string,
  values: TermOptionValues
): Promise<SaveTaxonomyOptionsResult> {
  const taxonomy = await allowedTaxonomy(taxonomyName, "manage");
  if (!taxonomy) return { ok: false, error: "Not allowed." };

  const result = await saveTaxonomyOptions(taxonomy.name, values);
  if (!result.ok) return result;

  revalidatePath(`${taxonomyHref(taxonomy.name)}/settings`);
  if (taxonomy.routable) {
    const root = await findCanonicalRoute(taxonomyRootTargetType(taxonomy.name), null);
    if (root) revalidatePath(`/${root.urlPath}`);
  }

  return result;
}

// The taxonomy option counterpart of loadTermOptionChoices.
export async function loadTaxonomyOptionChoices(
  taxonomyName: string,
  optionKey: string,
  args: Record<string, unknown> = {}
): Promise<SettingOption[]> {
  if (!(await allowedTaxonomy(taxonomyName, "manage"))) {
    throw new Error("[nextpress] not authorised");
  }

  const field = nextpressRegistries.taxonomies
    .taxonomyOptionsFor(taxonomyName)
    .find((option) => option.key === optionKey);
  if (!field || field.type !== "select") return [];

  return loadOptions(field.options, args);
}
