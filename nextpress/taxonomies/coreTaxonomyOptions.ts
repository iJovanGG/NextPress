import { ALL_TAXONOMIES, type OmitFromTermOption } from "NextPress/registries/types/taxonomies";
import { CORE_TERM_OPTIONS } from "./coreTermOptions";

export const ARCHIVE_TITLE_OPTION = "core:archiveTitle";

const ARCHIVE_TITLE_FIELD: OmitFromTermOption<"owner"> = {
  type: "text",
  key: ARCHIVE_TITLE_OPTION,
  label: "Title",
  description: "The title in the browser tab and in search results. Leave empty to use the plural label.",
  maxLength: 200,
  taxonomy: ALL_TAXONOMIES,
  category: "Title",
  routableOnly: true,
};

// For every routable taxonomy's root: the title, then the same SEO fields as a term.
export const CORE_TAXONOMY_OPTIONS: OmitFromTermOption<"owner">[] = [ARCHIVE_TITLE_FIELD, ...CORE_TERM_OPTIONS];
