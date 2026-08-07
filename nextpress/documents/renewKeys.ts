import type { CanvasNode } from "NextPress/documents/tree";
import { isRegionMap, type RegionContent } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";

// Old node key to new node key.
type KeyMap = Map<string, string>;

function renewNode(node: CanvasNode, renamed: KeyMap): CanvasNode {
  const key = `${node.elementId}-${crypto.randomUUID()}`;
  renamed.set(node.key, key);
  const children = node.children.map((child) => renewNode(child, renamed));
  return { ...node, key, children };
}

function renewNodes(nodes: CanvasNode[], renamed: KeyMap): CanvasNode[] {
  return nodes.map((node) => renewNode(node, renamed));
}

function renewRegions(regions: Record<string, CanvasNode[]>, renamed: KeyMap): Record<string, CanvasNode[]> {
  const renewed = Object.entries(regions).map(([name, nodes]) => [name, renewNodes(nodes, renamed)]);
  return Object.fromEntries(renewed);
}

// An entry for a key that is not in the content is dropped.
function renameKeys<Value>(record: Record<string, Value>, renamed: KeyMap): Record<string, Value> {
  const kept = Object.entries(record).filter(([key]) => renamed.has(key));
  const moved = kept.map(([key, value]) => [renamed.get(key), value]);
  return Object.fromEntries(moved);
}

function renameViewports(
  viewports: NonNullable<StyleMap["viewports"]>,
  renamed: KeyMap
): NonNullable<StyleMap["viewports"]> {
  const moved = Object.entries(viewports).map(([id, nodes]) => [id, renameKeys(nodes, renamed)]);
  return Object.fromEntries(moved);
}

function renameStyles(styles: StyleMap, renamed: KeyMap): StyleMap {
  return {
    ...(styles.viewports && { viewports: renameViewports(styles.viewports, renamed) }),
    ...(styles.nodes && { nodes: renameKeys(styles.nodes, renamed) }),
  };
}

// A new key for each node, with the styles moved to the new keys.
export function renewTreeKeys(
  nodes: CanvasNode[],
  styles: StyleMap
): { content: CanvasNode[]; styleSettings: StyleMap } {
  const renamed: KeyMap = new Map();
  const content = renewNodes(nodes, renamed);
  return { content, styleSettings: renameStyles(styles, renamed) };
}

// A new key for each node, with the styles moved to the new keys.
export function renewContentKeys(
  content: RegionContent,
  styles: StyleMap
): { content: RegionContent; styleSettings: StyleMap } {
  const renamed: KeyMap = new Map();
  const renewed = isRegionMap(content) ? renewRegions(content, renamed) : renewNodes(content, renamed);
  return { content: renewed, styleSettings: renameStyles(styles, renamed) };
}
