import type { CanvasNode } from "NextPress/documents/tree";
import { regionName } from "NextPress/documents/regions";
import type { FilterContext } from "NextPress/filters/filterContext";
import { filterOutcome, isOmitted } from "NextPress/filters/filterOutcome";

function omittedByFilter(node: CanvasNode, filterContext: FilterContext | object): boolean {
  return node.filter !== undefined && isOmitted(filterOutcome(node.filter, filterContext));
}

// A locked layout shows no node that its filter omits, and no region below one.
// The content inside a region keeps its nodes, because the page's own elements show an overlay.
export function withoutOmittedLayout(tree: CanvasNode[], filterContext: FilterContext | object): CanvasNode[] {
  return tree
    .filter((node) => !omittedByFilter(node, filterContext))
    .map((node) =>
      regionName(node) === undefined
        ? { ...node, children: withoutOmittedLayout(node.children, filterContext) }
        : node
    );
}
