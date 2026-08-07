// Where a drop in a children wrapper goes, from the pointer and the children's
// boxes. It reads no DOM.

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

// The axis on which the children follow each other. With `reverse`, the DOM
// order runs right to left or bottom to top.
export interface DropLayout {
  axis: "x" | "y";
  reverse: boolean;
}

// `nearest` is the DOM index of the nearest child. `end` is true when the
// pointer is right of or below its center, where the insertion line goes.
export interface DropSpot {
  index: number;
  nearest: number;
  end: boolean;
}

export function dropLayout(style: Pick<CSSStyleDeclaration, "display" | "flexDirection" | "gridAutoFlow">): DropLayout {
  if (style.display.includes("grid")) {
    return { axis: style.gridAutoFlow.startsWith("column") ? "y" : "x", reverse: false };
  }
  if (style.display.includes("flex")) {
    return { axis: style.flexDirection.startsWith("row") ? "x" : "y", reverse: style.flexDirection.endsWith("-reverse") };
  }
  return { axis: "y", reverse: false };
}

// The distance from the point to the box, 0 inside it.
function distance(x: number, y: number, box: Box): number {
  const dx = Math.max(box.left - x, 0, x - (box.left + box.width));
  const dy = Math.max(box.top - y, 0, y - (box.top + box.height));
  return Math.hypot(dx, dy);
}

// Before or after the child nearest to the pointer, of the children with a
// size. Undefined when no child has a size.
export function dropSpot(x: number, y: number, boxes: Box[], layout: DropLayout): DropSpot | undefined {
  let nearest: number | undefined;
  for (const [index, box] of boxes.entries()) {
    if (box.width === 0 || box.height === 0) continue;
    if (nearest === undefined || distance(x, y, box) < distance(x, y, boxes[nearest])) nearest = index;
  }
  if (nearest === undefined) return undefined;

  const box = boxes[nearest];
  const end = layout.axis === "x" ? x > box.left + box.width / 2 : y > box.top + box.height / 2;
  return { index: nearest + (end !== layout.reverse ? 1 : 0), nearest, end };
}

// The insertion line on the side of `box` that the pointer is on: vertical for
// the axis x, horizontal for the axis y. 2px wide, centered on the edge.
export function insertionLine(box: Box, axis: DropLayout["axis"], end: boolean): Box {
  return axis === "x"
    ? { left: (end ? box.left + box.width : box.left) - 1, top: box.top, width: 2, height: box.height }
    : { left: box.left, top: (end ? box.top + box.height : box.top) - 1, width: box.width, height: 2 };
}
