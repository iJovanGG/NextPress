import { extractRegions, nodesOf, spliceRegions, type RegionContent } from "NextPress/documents/regions";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";

export interface PageDocumentDefault {
  content: RegionContent;
  styleSettings: StyleMap;
}

// What a page can go back to: the page start of its type, and the effective
// default of the chosen special type when it has one.
export interface PageDefaults {
  pageStart: PageDocumentDefault;
  specialDefault?: PageDocumentDefault;
}

// A marked Reset, and the special type that the page settings chose.
export interface DefaultContentRequest {
  reset: boolean;
  specialType?: string;
}

interface CanvasDocument {
  tree: CanvasNode[];
  styleSettings: StyleMap;
}

// What OK of the page settings puts on the canvas, or undefined to keep it. A flat
// default goes into the first region.
export function chooseDefaultContent(
  request: DefaultContentRequest,
  current: CanvasDocument,
  defaults: PageDefaults
): CanvasDocument | undefined {
  const chosen = chooseDefault(request, current, defaults);
  if (!chosen) return undefined;
  return { tree: spliceRegions(current.tree, chosen.content), styleSettings: chosen.styleSettings };
}

function chooseDefault(
  request: DefaultContentRequest,
  current: CanvasDocument,
  defaults: PageDefaults
): PageDocumentDefault | undefined {
  if (request.reset) return defaults.specialDefault ?? defaults.pageStart;
  if (request.specialType === undefined || !defaults.specialDefault) return undefined;
  return hasNoContent(current, defaults.pageStart) ? defaults.specialDefault : undefined;
}

// Empty regions, or the page start left as it was. The page start goes through the
// same layout first, so a flat start compares with the regions of several.
function hasNoContent(current: CanvasDocument, pageStart: PageDocumentDefault): boolean {
  const content = extractRegions(current.tree);
  if (nodesOf(content).length === 0) return true;

  const startContent = extractRegions(spliceRegions(current.tree, pageStart.content));
  const page = JSON.stringify([content, current.styleSettings]);
  return page === JSON.stringify([startContent, pageStart.styleSettings]);
}
