import { COMMON_PAGE_OPTIONS, SEO_GROUP } from "NextPress/page-types/commonPageOptions";
import { ALL_TAXONOMIES, type OmitFromTermOption } from "NextPress/registries/types/taxonomies";

const SEO_CATEGORY = "SEO";

type PageOption = (typeof COMMON_PAGE_OPTIONS)[number];

function isSeoPageOption(option: PageOption): boolean {
  return "group" in option && option.group === SEO_GROUP;
}

// A page option minus what only a page type has: its type and its tab.
function seoTermOption(option: PageOption): OmitFromTermOption<"owner"> {
  const { pageType: _pageType, group: _group, ...field } = option as PageOption & { group?: string };

  return { ...field, taxonomy: ALL_TAXONOMIES, category: SEO_CATEGORY, routableOnly: true };
}

// The page SEO fields, for every routable taxonomy's terms.
export const CORE_TERM_OPTIONS: OmitFromTermOption<"owner">[] = COMMON_PAGE_OPTIONS.filter(isSeoPageOption).map(
  seoTermOption
);
