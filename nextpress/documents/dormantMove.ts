import { insertNode, type CanvasNode } from "./tree";
import { findRegions, type DormantContent } from "./regions";

// Moves the nodes of a missing region to the end of a region in the tree.
export interface DormantMove {
  from: string;
  to: string;
}

// The moves run in list order, so two moves to one target keep that order. A
// move whose source or target is absent is skipped.
export function moveDormantContent(
  tree: CanvasNode[],
  dormant: DormantContent,
  moves: DormantMove[]
): { tree: CanvasNode[]; dormant: DormantContent } {
  let movedTree = tree;
  let remaining = dormant;

  for (const { from, to } of moves) {
    const nodes = remaining[from];
    const target = findRegions(movedTree).find((entry) => entry.name === to)?.node;
    if (!nodes || !target) continue;

    movedTree = appendNodes(movedTree, target, nodes);
    const { [from]: _moved, ...rest } = remaining;
    remaining = rest;
  }

  return { tree: movedTree, dormant: remaining };
}

function appendNodes(tree: CanvasNode[], target: CanvasNode, nodes: CanvasNode[]): CanvasNode[] {
  return nodes.reduce(
    (current, node, offset) => insertNode(current, target.key, target.children.length + offset, node),
    tree
  );
}
