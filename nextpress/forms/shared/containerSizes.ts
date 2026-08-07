// No "use client": the save action checks width keys with these on the server.

// The widths of the container a form sits in, from the widest to the narrowest.
// The ids are the keys of the stored field widths, so they must never change.
export interface ContainerSize {
  id: string;
  name: string;
  // Undefined for the widest size, which has no upper limit.
  maxWidth?: number;
}

export const CONTAINER_SIZES: readonly ContainerSize[] = [
  { id: "xlarge", name: "Extra large" },
  { id: "large", name: "Large", maxWidth: 1366 },
  { id: "medium", name: "Medium", maxWidth: 1024 },
  { id: "small", name: "Small", maxWidth: 767 },
];

export const WIDEST_SIZE = "xlarge";

export const CONTAINER_SIZE_IDS: readonly string[] = CONTAINER_SIZES.map((size) => size.id);

export function containerSizeById(id: string): ContainerSize | undefined {
  return CONTAINER_SIZES.find((size) => size.id === id);
}

// "≤ 1366px", or "Any width" for the widest size.
export function limitLabel(size: ContainerSize): string {
  return size.maxWidth === undefined ? "Any width" : `≤ ${size.maxWidth}px`;
}

// "Large (≤ 1366px)", or "Extra large (any width)".
export function sizeLabel(size: ContainerSize): string {
  if (size.maxWidth === undefined) return `${size.name} (any width)`;
  return `${size.name} (${limitLabel(size)})`;
}
