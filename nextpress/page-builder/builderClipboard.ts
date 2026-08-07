import { isRecord } from "NextPress/helpers/isRecord";
import { type NodeStyleSet, type StyleMap } from "NextPress/documents/styleMap";
import type { CanvasNode } from "NextPress/documents/tree";

// What Copy and Copy style keep. localStorage is shared by every tab of the
// site, so a copy pastes in another tab.
export interface CopiedElement {
  node: CanvasNode;
  styles: StyleMap;
}

export interface CopiedStyle extends NodeStyleSet {
  // The element the style comes from, which decides what its own style fields are.
  elementId: string;
}

const ELEMENT = { key: "nextpress:builder:copied-element", marker: "nextpress-element" };
const STYLE = { key: "nextpress:builder:copied-style", marker: "nextpress-style" };
const VERSION = 1;

// Throws when the browser refuses the write, such as in a full or blocked store.
function write(slot: typeof ELEMENT, value: object): void {
  localStorage.setItem(slot.key, JSON.stringify({ marker: slot.marker, version: VERSION, ...value }));
}

// Undefined when the slot is empty, or the store or its data cannot be read.
function read(slot: typeof ELEMENT): Record<string, unknown> | undefined {
  try {
    const raw = localStorage.getItem(slot.key);
    if (raw === null) return undefined;
    const data: unknown = JSON.parse(raw);
    return isRecord(data) && data.marker === slot.marker && data.version === VERSION ? data : undefined;
  } catch {
    return undefined;
  }
}

function isNode(value: unknown): value is CanvasNode {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.elementId === "string" &&
    isRecord(value.props) &&
    isRecord(value.settings) &&
    Array.isArray(value.children) &&
    value.children.every(isNode)
  );
}

export function writeCopiedElement(copied: CopiedElement): void {
  write(ELEMENT, copied);
}

export function readCopiedElement(): CopiedElement | undefined {
  const data = read(ELEMENT);
  if (!data || !isNode(data.node) || !isRecord(data.styles)) return undefined;
  return { node: data.node, styles: data.styles };
}

export function writeCopiedStyle(copied: CopiedStyle): void {
  write(STYLE, copied);
}

export function readCopiedStyle(): CopiedStyle | undefined {
  const data = read(STYLE);
  if (!data || typeof data.elementId !== "string" || !isRecord(data.viewports) || !isRecord(data.nodes)) return undefined;
  // The CSS generator checks every value when the style is used.
  return { elementId: data.elementId, viewports: data.viewports as CopiedStyle["viewports"], nodes: data.nodes };
}
