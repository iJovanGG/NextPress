import { findRegions, isRegionMap, type RegionContent } from "NextPress/documents/regions";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";

// Sorted keys, and no empty objects or arrays: the stored form of a value can
// differ from the form of its default in both.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value)
      .map(([key, entry]): [string, unknown] => [key, canonical(entry)])
      .filter(([, entry]) => !(typeof entry === "object" && entry !== null && Object.keys(entry).length === 0))
      .sort(([a], [b]) => a.localeCompare(b))
  );
}

// Node keys are dropped, since a default built twice has two sets of them.
function withoutKeys(nodes: CanvasNode[]): unknown[] {
  return nodes.map((node) => ({ ...node, key: undefined, children: withoutKeys(node.children) }));
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

export function sameLayout(
  a: { content: CanvasNode[]; styleSettings: StyleMap },
  b: { content: CanvasNode[]; styleSettings: StyleMap }
): boolean {
  return same(withoutKeys(a.content), withoutKeys(b.content)) && same(a.styleSettings, b.styleSettings);
}

// A flat array is the first region's content, so both sides are put in the
// keyed form first.
function byRegion(content: RegionContent, layout: CanvasNode[]): Record<string, unknown[]> {
  if (isRegionMap(content)) {
    return Object.fromEntries(Object.entries(content).map(([name, nodes]) => [name, withoutKeys(nodes)]));
  }

  const first = findRegions(layout)[0]?.name;
  return first === undefined ? {} : { [first]: withoutKeys(content) };
}

export function sameRegions(
  a: { content: RegionContent; styleSettings: StyleMap },
  b: { content: RegionContent; styleSettings: StyleMap },
  layout: CanvasNode[]
): boolean {
  return same(byRegion(a.content, layout), byRegion(b.content, layout)) && same(a.styleSettings, b.styleSettings);
}
