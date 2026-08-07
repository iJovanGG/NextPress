import { elementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";

// A bare reference names the addon's own element; "*" and full ids pass through.
export function qualify(name: string, value: unknown): unknown {
  if (typeof value !== "string" || value === "*" || value.includes(":")) return value;
  return elementId(name, value);
}

export function qualifyTree(name: string, nodes: CanvasNode[]): CanvasNode[] {
  return nodes.map((node) =>
    node && typeof node === "object"
      ? {
          ...node,
          elementId: qualify(name, node.elementId) as string,
          children: Array.isArray(node.children) ? qualifyTree(name, node.children) : node.children,
        }
      : node
  );
}
