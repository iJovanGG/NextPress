import type { Metadata } from "next";
import { pageMetadata } from "NextPress/head/pageMetadata";
import { getSiteSettings } from "NextPress/head/siteSettings";
import {
  META_DESCRIPTION_OPTION,
  OG_DESCRIPTION_OPTION,
  OG_IMAGE_OPTION,
  TWITTER_DESCRIPTION_OPTION,
  TWITTER_IMAGE_OPTION,
} from "NextPress/page-types/commonPageOptions";
import type { PageMeta } from "NextPress/registries/types/pageTypes";
import type { TermOptionValues } from "NextPress/registries/types/taxonomies";
import { ARCHIVE_TITLE_OPTION } from "NextPress/taxonomies/coreTaxonomyOptions";
import { getTaxonomyOptions } from "NextPress/taxonomies/taxonomyOptionValues";
import { taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import { termOptionValuesFor } from "NextPress/taxonomies/termOptionValues";
import { nonEmptyText } from "NextPress/helpers/text";
import type { ArchiveTarget } from "./resolveRoute";

// What an empty term field takes from the taxonomy settings. The title, the robots
// flags and the share titles are not here: they would be wrong on a term.
const INHERITED_OPTIONS = [
  META_DESCRIPTION_OPTION,
  OG_DESCRIPTION_OPTION,
  OG_IMAGE_OPTION,
  TWITTER_DESCRIPTION_OPTION,
  TWITTER_IMAGE_OPTION,
];

function isFilled(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function withTaxonomyDefaults(termOptions: TermOptionValues, taxonomyOptions: TermOptionValues): PageMeta {
  const options: PageMeta = { ...termOptions };

  for (const key of INHERITED_OPTIONS) {
    if (!isFilled(termOptions[key]) && isFilled(taxonomyOptions[key])) {
      options[key] = taxonomyOptions[key];
    }
  }

  return options;
}

// A term archive takes the term title and its option values, the root the taxonomy's
// settings and plural label.
export async function archiveMetadata(archive: ArchiveTarget, path: string): Promise<Metadata> {
  if (archive.term) return termArchiveMetadata(archive.taxonomy, archive.term, path);

  return rootArchiveMetadata(archive, path);
}

// An empty description or share image takes the taxonomy's own.
async function termArchiveMetadata(
  taxonomy: ArchiveTarget["taxonomy"],
  term: NonNullable<ArchiveTarget["term"]>,
  path: string
): Promise<Metadata> {
  const termOptions = termOptionValuesFor(taxonomy.name, term.options);
  const taxonomyOptions = await getTaxonomyOptions(taxonomy.name);

  return pageMetadata({
    page: { title: term.title },
    options: withTaxonomyDefaults(termOptions, taxonomyOptions),
    path,
    site: await getSiteSettings(),
  });
}

// The Title setting is for the browser title only: the share cards keep the label.
async function rootArchiveMetadata({ taxonomy }: ArchiveTarget, path: string): Promise<Metadata> {
  const options = await getTaxonomyOptions(taxonomy.name);
  const label = taxonomyLabel(taxonomy);

  return pageMetadata({
    page: { title: nonEmptyText(options[ARCHIVE_TITLE_OPTION]) ?? label, shareTitle: label },
    options,
    path,
    site: await getSiteSettings(),
  });
}
