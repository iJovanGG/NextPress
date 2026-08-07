import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CoreDataLoader } from "NextPress/page-builder/registry/types";
import { loadCodeData } from "./codeHighlight";
import { loadFormData } from "./formData";
import { loadIconData } from "./iconData";
import { loadLogoData } from "./logo";
import { loadMenuListData } from "./menuList";
import { loadTaxonomyPagesData } from "./taxonomyPages";
import { loadFooterData, loadHeaderData } from "./themeParts";

// The core elements whose data the host loads, by id. coreElementComponents
// attaches each one, and the builder's data action looks it up here.
export const coreElementData: Record<string, CoreDataLoader> = {
  [coreElementId("header")]: loadHeaderData,
  [coreElementId("footer")]: loadFooterData,
  [coreElementId("taxonomyPages")]: loadTaxonomyPagesData,
  [coreElementId("logo")]: loadLogoData,
  [coreElementId("menu")]: loadMenuListData,
  [coreElementId("code")]: loadCodeData,
  [coreElementId("icon")]: loadIconData,
  [coreElementId("form")]: loadFormData,
};
