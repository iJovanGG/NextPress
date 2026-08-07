import { CONTAINER_SIZE_IDS } from "./containerSizes";

// No "use client": the save action checks widths with these on the server.

// A form lays its fields out on a grid of ten columns, so each width is a whole
// number of columns.
export const FIELD_WIDTHS = [100, 70, 50, 30, 20, 10] as const;
export type FieldWidth = (typeof FIELD_WIDTHS)[number];

export const DEFAULT_WIDTH: FieldWidth = 100;

// Written out in full: Tailwind finds a class only as one whole string.
export const WIDTH_SPAN_CLASSES: Record<FieldWidth, string> = {
  100: "col-span-10",
  70: "col-span-7",
  50: "col-span-5",
  30: "col-span-3",
  20: "col-span-2",
  10: "col-span-1",
};

// The same spans for a container narrower than a size's maximum width. The
// limit is one pixel more than the size, because the query is "less than".
const CONTAINER_SPAN_CLASSES = {
  large: {
    100: "@max-[1367px]:col-span-10",
    70: "@max-[1367px]:col-span-7",
    50: "@max-[1367px]:col-span-5",
    30: "@max-[1367px]:col-span-3",
    20: "@max-[1367px]:col-span-2",
    10: "@max-[1367px]:col-span-1",
  },
  medium: {
    100: "@max-[1025px]:col-span-10",
    70: "@max-[1025px]:col-span-7",
    50: "@max-[1025px]:col-span-5",
    30: "@max-[1025px]:col-span-3",
    20: "@max-[1025px]:col-span-2",
    10: "@max-[1025px]:col-span-1",
  },
  small: {
    100: "@max-[768px]:col-span-10",
    70: "@max-[768px]:col-span-7",
    50: "@max-[768px]:col-span-5",
    30: "@max-[768px]:col-span-3",
    20: "@max-[768px]:col-span-2",
    10: "@max-[768px]:col-span-1",
  },
} satisfies Record<string, Record<FieldWidth, string>>;

// Keyed by container size id. A size with no entry inherits.
export type FieldWidths = Partial<Record<string, FieldWidth>>;

export function isFieldWidth(value: unknown): value is FieldWidth {
  return (FIELD_WIDTHS as readonly unknown[]).includes(value);
}

// What a size inherits: the nearest wider size with a width of its own, else
// the default. CONTAINER_SIZE_IDS runs from the widest to the narrowest.
export function inheritedWidth(widths: FieldWidths | undefined, sizeId: string): FieldWidth {
  const wider = CONTAINER_SIZE_IDS.slice(0, CONTAINER_SIZE_IDS.indexOf(sizeId)).reverse();

  for (const id of wider) {
    const width = widths?.[id];
    if (width !== undefined) return width;
  }
  return DEFAULT_WIDTH;
}

// The classes that lay a field out by the width of its container, which needs
// the `@container` class. A narrower container inherits, because each query
// matches every narrower container.
export function fieldSpanClasses(widths: FieldWidths | undefined): string {
  const classes = [WIDTH_SPAN_CLASSES[widths?.xlarge ?? DEFAULT_WIDTH]];

  for (const [sizeId, spans] of Object.entries(CONTAINER_SPAN_CLASSES)) {
    const width = widths?.[sizeId];
    if (width !== undefined) classes.push(spans[width]);
  }

  return classes.join(" ");
}

// A size's own width, or none to make it inherit again. Undefined when no size
// has a width.
export function changeWidth(
  widths: FieldWidths | undefined,
  sizeId: string,
  width: FieldWidth | undefined
): FieldWidths | undefined {
  const changed = { ...widths, [sizeId]: width };
  if (width === undefined) delete changed[sizeId];
  return Object.keys(changed).length === 0 ? undefined : changed;
}

// What is wrong with a posted widths value, or undefined.
export function widthsProblem(widths: unknown): string | undefined {
  if (typeof widths !== "object" || widths === null || Array.isArray(widths)) {
    return "The widths must be an object.";
  }

  for (const [sizeId, width] of Object.entries(widths)) {
    if (!CONTAINER_SIZE_IDS.includes(sizeId)) return `The container size ${sizeId} is not known.`;
    if (!isFieldWidth(width)) return `The width for ${sizeId} must be one of ${FIELD_WIDTHS.join(", ")}.`;
  }

  return undefined;
}
