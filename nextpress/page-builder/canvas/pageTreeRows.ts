import type { CanvasNode } from "NextPress/documents/tree";
import { findRegions } from "NextPress/documents/regions";

// One line of the page tree. `parentKey` and `index` are the node's place in the
// document, which a drop before or after the row uses.
export interface TreeRow {
  node: CanvasNode;
  depth: number;
  parentKey: string | null;
  index: number;
  // A region of a locked layout: it only holds content.
  region: boolean;
}

export type DropZone = "before" | "after" | "inside";

function rowsOf(
  nodes: CanvasNode[],
  parentKey: string | null,
  depth: number,
  expanded: ReadonlySet<string>,
  regionKeys: ReadonlySet<string>
): TreeRow[] {
  return nodes.flatMap((node, index) => {
    const row: TreeRow = { node, depth, parentKey, index, region: regionKeys.has(node.key) };
    const children = expanded.has(node.key)
      ? rowsOf(node.children, node.key, depth + 1, expanded, regionKeys)
      : [];
    return [row, ...children];
  });
}

// A locked layout shows its regions only. One region shows its content at the root.
export function visibleRows(tree: CanvasNode[], locked: boolean, expanded: ReadonlySet<string>): TreeRow[] {
  if (!locked) return rowsOf(tree, null, 0, expanded, new Set());

  const regions = findRegions(tree).map((entry) => entry.node);
  const regionKeys = new Set(regions.map((region) => region.key));
  if (regions.length === 1) return rowsOf(regions[0].children, regions[0].key, 0, expanded, regionKeys);

  return rowsOf(regions, null, 0, expanded, regionKeys);
}

// The keys above the node, outermost first. Empty when the node is not in the tree.
export function ancestorKeys(tree: CanvasNode[], key: string): string[] {
  const path = (nodes: CanvasNode[]): string[] | undefined => {
    for (const node of nodes) {
      if (node.key === key) return [];
      const inside = path(node.children);
      if (inside) return [node.key, ...inside];
    }
    return undefined;
  };
  return path(tree) ?? [];
}

// The keys of the nodes that a filter omits whose ancestors are not omitted.
export function outermostOmitted(tree: CanvasNode[], omits: (node: CanvasNode) => boolean): Set<string> {
  const found = new Set<string>();
  const walk = (nodes: CanvasNode[]) => {
    for (const node of nodes) {
      if (omits(node)) found.add(node.key);
      else walk(node.children);
    }
  };
  walk(tree);
  return found;
}

// The upper quarter is before, the lower quarter is after, the middle is inside.
// A row that takes no children splits at its middle.
export function dropZone(y: number, top: number, height: number, container: boolean): DropZone {
  const offset = height === 0 ? 0.5 : (y - top) / height;
  if (container) {
    if (offset < 0.25) return "before";
    if (offset > 0.75) return "after";
    return "inside";
  }
  return offset < 0.5 ? "before" : "after";
}
