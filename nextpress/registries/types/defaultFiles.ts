import type { CanvasNode } from "NextPress/documents/tree";
import type { RegionContent } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";

// The JSON files of a default that an addon declares.
export interface DefaultFiles {
  // The default content.
  content?: string;
  // The default style map.
  styles?: string;
}

// A default tree, with new node keys and its CSS compiled.
export interface DefaultTree {
  content: CanvasNode[];
  styleSettings: StyleMap;
  css: string;
}

// Default content by region, with new node keys. It has no CSS of its own.
export interface DefaultContent {
  content: RegionContent;
  styleSettings: StyleMap;
}
