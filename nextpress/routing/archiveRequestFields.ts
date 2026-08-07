import type { TaxonomyRequestFields } from "NextPress/request-store/requestStore";
import { getTaxonomyOptions } from "NextPress/taxonomies/taxonomyOptionValues";
import { termOptionValuesFor } from "NextPress/taxonomies/termOptionValues";
import type { ArchiveTarget } from "./resolveRoute";

// What the render context holds for an archive in place of a page.
export async function archiveRequestFields({ taxonomy, term, parents }: ArchiveTarget): Promise<TaxonomyRequestFields> {
  const taxonomyFields = {
    taxonomyName: taxonomy.name,
    taxonomySlug: taxonomy.slug,
    taxonomyOptions: await getTaxonomyOptions(taxonomy.name),
  };
  if (!term) return { ...taxonomyFields, taxonomyRoot: true };

  return {
    ...taxonomyFields,
    taxonomyRoot: false,
    termId: term.id,
    termSlug: term.slug,
    termTitle: term.title,
    termOptions: termOptionValuesFor(taxonomy.name, term.options),
    parents,
  };
}
