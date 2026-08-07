import { isDeepStrictEqual } from "node:util";
import { nodesOf, type RegionContent } from "NextPress/documents/regions";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface ContentWithStyles {
  content: RegionContent;
  styleSettings: StyleMap;
}

// The node's style entries by viewport, and its all-viewport values.
function stylesOf(styleSettings: StyleMap, key: string) {
  const viewports = Object.entries(styleSettings.viewports ?? {}).filter(([, nodes]) => nodes[key] !== undefined);
  return { viewports: Object.fromEntries(viewports.map(([id, nodes]) => [id, nodes[key]])), shared: styleSettings.nodes?.[key] };
}

function unchanged(node: CanvasNode, baseline: ContentWithStyles, stored: Map<string, CanvasNode>, styleSettings: StyleMap): boolean {
  const before = stored.get(node.key);
  return (
    before !== undefined &&
    before.elementId === node.elementId &&
    isDeepStrictEqual(before.props, node.props) &&
    isDeepStrictEqual(before.settings, node.settings) &&
    isDeepStrictEqual(stylesOf(baseline.styleSettings, node.key), stylesOf(styleSettings, node.key))
  );
}

// The error for a save that adds or changes an element the role cannot place,
// or undefined. A blocked node passes when the baseline holds it unchanged.
export function blockedElementsError(
  role: string,
  submitted: ContentWithStyles,
  baseline: ContentWithStyles
): string | undefined {
  const stored = new Map(nodesOf(baseline.content).map((node) => [node.key, node]));
  const labels = new Set<string>();

  for (const node of nodesOf(submitted.content)) {
    const element = nextpressRegistries.elements.get(node.elementId);
    if (!element || nextpressRegistries.roles.canPlaceElement(role, element.id, element.requiredRoles)) continue;
    if (unchanged(node, baseline, stored, submitted.styleSettings)) continue;
    labels.add(element.label ?? element.name);
  }

  return labels.size > 0 ? `You cannot add or change: ${[...labels].join(", ")}` : undefined;
}
