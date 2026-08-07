// Under 2 x 768 px, so Gemini cuts an image into at most 4 tiles.
export const MAX_EDGE = 1500;

export const MAX_IMAGES = 4;

// Any image the browser decodes, except SVG: it is code, not pixels.
export function isRasterImage(type: string): boolean {
  return type.startsWith("image/") && type !== "image/svg+xml";
}

// Scales down so the longest side is at most MAX_EDGE. Never scales up.
export function fitWithin(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export type PagePlan = { width: number; parts: { top: number; height: number }[] } | "too long";

// The parts of a page capture, in the pixels of the images. The width is scaled down to
// MAX_EDGE first, then the page is cut into parts of at most MAX_EDGE tall.
export function planPageCapture(width: number, height: number): PagePlan {
  const scaled = fitWithinWidth(width, height);
  const count = Math.ceil(scaled.height / MAX_EDGE);
  if (count > MAX_IMAGES) return "too long";
  return {
    width: scaled.width,
    parts: Array.from({ length: count }, (_, index) => ({
      top: index * MAX_EDGE,
      height: Math.min(MAX_EDGE, scaled.height - index * MAX_EDGE),
    })),
  };
}

function fitWithinWidth(width: number, height: number) {
  const scale = Math.min(1, MAX_EDGE / width);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
