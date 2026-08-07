// The screen widths the Style and Advanced tabs have values for, from widest to narrowest.
// The ids are the keys of the style map, so they must never change.

export type ViewportIcon = "monitor" | "laptop" | "tablet" | "phone";

export interface Viewport {
  id: string;
  label: string;
  icon: ViewportIcon;
  // Undefined for Desktop, which has no upper limit.
  maxWidth?: number;
}

export const VIEWPORTS: readonly Viewport[] = [
  { id: "desktop", label: "Desktop", icon: "monitor" },
  { id: "notebook", label: "Notebook", icon: "laptop", maxWidth: 1366 },
  { id: "tablet", label: "Tablet portrait", icon: "tablet", maxWidth: 1024 },
  { id: "mobile", label: "Mobile", icon: "phone", maxWidth: 767 },
];

export const DESKTOP = "desktop";

export const VIEWPORT_IDS: readonly string[] = VIEWPORTS.map((viewport) => viewport.id);

export function viewportById(id: string): Viewport | undefined {
  return VIEWPORTS.find((viewport) => viewport.id === id);
}

// -1 for an unknown id.
export function viewportIndex(id: string): number {
  return VIEWPORTS.findIndex((viewport) => viewport.id === id);
}
