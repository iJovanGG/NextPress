import type { CanvasNode } from "NextPress/documents/tree";
import {
  collectElementIds,
  dormantContent,
  type DormantContent,
  hasRegion,
  spliceRegions,
  type RegionContent,
} from "NextPress/documents/regions";
import { layoutStylesheet, loadRenderLayout } from "NextPress/templates/loadTemplates";

export interface ComposedPage {
  tree: CanvasNode[];
  // Union of the page's and the layout's element ids.
  elements: string[];
  // Whether the type has a layout, which the author cannot edit around a page.
  hasLayout: boolean;
  // Whether the layout has a region that can accept page content.
  hasRegion: boolean;
  // The content of regions that the layout lacks, which does not render.
  dormantContent: DormantContent;
  // The layout's CSS: a stored file, or compiled default content.
  layoutStylesheet: { path: string } | { content: string } | undefined;
  // The page type of the layout that renders the page. Absent when no layout renders.
  templateName?: string;
}

export async function composePage(page: {
  pageType: string;
  content: RegionContent;
  elements: string[];
}): Promise<ComposedPage> {
  const loaded = await loadRenderLayout(page.pageType);
  const layout = loaded.content;

  const layoutHasRegion = hasRegion(layout);
  const tree = layoutHasRegion ? spliceRegions(layout, page.content) : layout;

  return {
    tree,
    // Derived from the layout being rendered, so a layout read from a default
    // still contributes its elements.
    elements: [...new Set([...page.elements, ...collectElementIds(layout)])].sort(),
    hasLayout: layout.length > 0,
    hasRegion: layoutHasRegion,
    dormantContent: dormantContent(layout, page.content),
    layoutStylesheet: layoutStylesheet(loaded),
    ...(loaded.templateName !== undefined && { templateName: loaded.templateName }),
  };
}
