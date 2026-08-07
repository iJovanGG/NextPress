import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import type { PasteCheck } from "../hooks/useBuilderManager";

export const containerId = coreElementId("container");

// A disabled action shows its reason as a tooltip.
export interface MenuAction {
  run: () => void;
  disabledReason?: string;
}

export interface MenuItem extends MenuAction {
  label: string;
}

// What the element menus of the canvas and of the page tree call, by node key.
export interface ElementMenuSource {
  canDuplicate: (key: string) => boolean;
  isMissing: (key: string) => boolean;
  placementError: (parentKey: string | null, elementId: string, movingKey?: string) => string | undefined;
  // A null key is the page root, which only the paste-only menu uses.
  pasteCheck: (key: string | null) => PasteCheck;
  canPasteStyle: (key: string) => boolean;
  onCopy: (key: string) => void;
  onPaste: (key: string | null) => void;
  onCopyStyle: (key: string) => void;
  onPasteStyle: (key: string) => void;
  onAddContainer: (key: string) => void;
  onDuplicate: (key: string) => void;
  onFilter: (key: string) => void;
  onRemove: (key: string) => void;
}

export function canAddContainer(source: Pick<ElementMenuSource, "placementError">, parentKey: string | null) {
  return source.placementError(parentKey, containerId) === undefined;
}

// Read each time a menu opens, as the copy may come from another tab.
function pasteItem(key: string | null, source: ElementMenuSource): MenuItem | undefined {
  const check = source.pasteCheck(key);
  return check.copied ? { label: "Paste", run: () => source.onPaste(key), disabledReason: check.error } : undefined;
}

// For a locked region and for the placeholder at the end of a region or of the page root.
export function pasteMenuItems(key: string | null, source: ElementMenuSource): MenuItem[] {
  return [pasteItem(key, source)].filter((item) => item !== undefined);
}

const MISSING_REASON = "Missing from the registry";

function duplicateReasonFor(key: string, source: ElementMenuSource): string | undefined {
  if (source.isMissing(key)) return MISSING_REASON;
  return source.canDuplicate(key) ? undefined : "Your role cannot duplicate this element or one inside it.";
}

// The order and the labels are the same in both menus.
export function elementMenuItems(node: CanvasNode, source: ElementMenuSource): MenuItem[] {
  const { key } = node;
  const duplicateReason = duplicateReasonFor(key, source);
  const styleReason = source.isMissing(key) ? MISSING_REASON : undefined;
  const items: Array<MenuItem | undefined> = [
    { label: "Copy", run: () => source.onCopy(key), disabledReason: duplicateReason },
    pasteItem(key, source),
    { label: "Copy style", run: () => source.onCopyStyle(key), disabledReason: styleReason },
    source.canPasteStyle(key)
      ? { label: "Paste style", run: () => source.onPasteStyle(key), disabledReason: styleReason }
      : undefined,
    node.elementId === containerId && canAddContainer(source, key)
      ? { label: "Add container", run: () => source.onAddContainer(key) }
      : undefined,
    { label: "Duplicate", run: () => source.onDuplicate(key), disabledReason: duplicateReason },
    { label: "Filter", run: () => source.onFilter(key) },
    { label: "Delete", run: () => source.onRemove(key) },
  ];
  return items.filter((item) => item !== undefined);
}
