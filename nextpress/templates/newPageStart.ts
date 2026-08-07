import type { RegionContent } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";
import { loadPageTemplate } from "NextPress/templates/loadTemplates";

// What a new page of the type starts with: the page template's content and
// styles, or nothing. The page owns them from then on.
export async function newPageStart(pageType: string): Promise<{ content: RegionContent; styleSettings: StyleMap }> {
  const template = await loadPageTemplate(pageType);
  return template
    ? { content: template.content, styleSettings: template.styleSettings }
    : { content: [], styleSettings: {} };
}
