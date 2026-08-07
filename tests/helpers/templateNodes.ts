import type { CanvasNode } from "NextPress/documents/tree";

export function node(elementId: string): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings: {}, children: [] };
}

export const ids = (nodes: CanvasNode[]) => nodes.map((entry) => entry.elementId);

// A taxonomy declaration needs all four capability keys.
export const TAXONOMY_CAPABILITIES = {
  manage: "manage_terms",
  edit: "manage_terms",
  delete: "manage_terms",
  assign: "manage_terms",
};
