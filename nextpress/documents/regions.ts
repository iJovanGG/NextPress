import { withSuffix } from "NextPress/db/queries/slug";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "./tree";

// Marks where a page's own content goes in a template.
export const REGION_ELEMENT_ID = coreElementId("pagecontent");

// A page's stored content: a flat array for one region, keyed by name for
// several.
export type RegionContent = CanvasNode[] | Record<string, CanvasNode[]>;

// The stored nodes of regions that the layout lacks, by region name.
export type DormantContent = Record<string, CanvasNode[]>;

export function isRegionMap(
  content: RegionContent
): content is Record<string, CanvasNode[]> {
  return !Array.isArray(content);
}

export function nodesOf(content: RegionContent): CanvasNode[] {
  const walk = (list: CanvasNode[]): CanvasNode[] => list.flatMap((node) => [node, ...walk(node.children ?? [])]);
  return walk(isRegionMap(content) ? Object.values(content).flat() : content);
}

// Applies the change to the nodes of each region, whatever shape the content has.
export function mapRegionContent(
  content: RegionContent,
  change: (nodes: CanvasNode[]) => CanvasNode[]
): RegionContent {
  return isRegionMap(content) ? mapRegionMap(content, change) : change(content);
}

function mapRegionMap(
  content: Record<string, CanvasNode[]>,
  change: (nodes: CanvasNode[]) => CanvasNode[]
): Record<string, CanvasNode[]> {
  const mapped: Record<string, CanvasNode[]> = {};
  for (const [name, nodes] of Object.entries(content)) mapped[name] = change(nodes);
  return mapped;
}

export function collectElementIds(content: RegionContent): string[] {
  const found = new Set<string>();

  const walk = (list: CanvasNode[]) => {
    for (const node of list) {
      found.add(node.elementId);
      if (node.children?.length) walk(node.children);
    }
  };

  if (isRegionMap(content)) for (const nodes of Object.values(content)) walk(nodes);
  else walk(content);

  return [...found].sort();
}

// A flat array belongs to the first region.
export function contentForRegion(
  content: RegionContent,
  name: string,
  firstRegionName: string | undefined
): CanvasNode[] {
  if (isRegionMap(content)) return content[name] ?? [];
  return name === firstRegionName ? content : [];
}

export interface RegionEntry {
  name: string;
  node: CanvasNode;
}

// A region's name, or undefined if the node is not a named region.
export function regionName(node: CanvasNode): string | undefined {
  if (node.elementId !== REGION_ELEMENT_ID) return undefined;

  const name = node.settings.name;
  if (typeof name !== "string") return undefined;

  const trimmed = name.trim();
  return trimmed === "" ? undefined : trimmed;
}

// Whether the layout has a region that can accept page content.
export function hasRegion(layout: CanvasNode[]): boolean {
  return findRegions(layout).length > 0;
}

// The content to save. A layout with no region shows no content, so the
// submission is empty and the stored content stays.
export function contentToStore(
  layout: CanvasNode[],
  stored: RegionContent,
  submitted: RegionContent
): RegionContent {
  return hasRegion(layout) ? submitted : stored;
}

// Every named region, in document order.
export function findRegions(nodes: CanvasNode[]): RegionEntry[] {
  const found: RegionEntry[] = [];

  const walk = (list: CanvasNode[]) => {
    for (const node of list) {
      const name = regionName(node);
      if (name !== undefined) found.push({ name, node });
      walk(node.children);
    }
  };

  walk(nodes);
  return found;
}

// Names used by more than one region, each reported once.
export function regionNameConflicts(nodes: CanvasNode[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const { name } of findRegions(nodes)) {
    if (seen.has(name)) duplicates.add(name);
    seen.add(name);
  }

  return [...duplicates];
}

// Pulls each region's children out of a composed tree, for saving.
export function extractRegions(nodes: CanvasNode[]): RegionContent {
  const regions = findRegions(nodes);

  if (regions.length <= 1) return regions[0]?.node.children ?? [];

  const content: Record<string, CanvasNode[]> = {};
  for (const { name, node } of regions) content[name] = node.children;
  return content;
}

// Drops saved content back into the template's regions, returning a new tree.
export function spliceRegions(
  nodes: CanvasNode[],
  content: RegionContent
): CanvasNode[] {
  const first = findRegions(nodes)[0]?.name;

  const walk = (list: CanvasNode[]): CanvasNode[] =>
    list.map((node) => {
      const name = regionName(node);
      if (name !== undefined) {
        return { ...node, children: contentForRegion(content, name, first) };
      }

      return { ...node, children: walk(node.children) };
    });

  return walk(nodes);
}

// The nodes of each region that the template no longer has. A region with no
// nodes is left out. A template with no region has none: the save keeps all.
export function dormantContent(
  nodes: CanvasNode[],
  content: RegionContent
): DormantContent {
  if (!isRegionMap(content) || !hasRegion(nodes)) return {};

  const live = new Set(findRegions(nodes).map((entry) => entry.name));
  return Object.fromEntries(
    Object.entries(content).filter(([name, regionNodes]) => !live.has(name) && regionNodes.length > 0)
  );
}

// `base`, or the lowest free suffix of it (-2, -3, ...).
export function uniqueRegionName(base: string, taken: string[]): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;

  let suffix = 2;
  while (used.has(withSuffix(base, suffix))) suffix += 1;
  return withSuffix(base, suffix);
}

export function hasContent(content: RegionContent | undefined): boolean {
  if (!content) return false;
  return Array.isArray(content) ? content.length > 0 : Object.keys(content).length > 0;
}
