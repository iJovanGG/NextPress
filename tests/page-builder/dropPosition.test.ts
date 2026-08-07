import { describe, expect, test } from "vitest";
import { dropLayout, dropSpot, insertionLine, type Box } from "NextPress/page-builder/canvas/dropPosition";

const ROW = { axis: "x", reverse: false } as const;
const COLUMN = { axis: "y", reverse: false } as const;

function box(left: number, top: number, width = 100, height = 50): Box {
  return { left, top, width, height };
}

// Grids of 100 x 50 cells, filled in DOM order.
function rowGrid(count: number, columns: number): Box[] {
  return Array.from({ length: count }, (_, index) => box((index % columns) * 100, Math.floor(index / columns) * 50));
}

function columnGrid(count: number, rows: number): Box[] {
  return Array.from({ length: count }, (_, index) => box(Math.floor(index / rows) * 100, (index % rows) * 50));
}

describe("dropSpot", () => {
  test("flex row: before the nearest child left of its center, after it right of its center", () => {
    const boxes = [box(0, 0), box(100, 0), box(200, 0)];

    expect(dropSpot(120, 25, boxes, ROW)).toEqual({ index: 1, nearest: 1, end: false });
    expect(dropSpot(180, 25, boxes, ROW)).toEqual({ index: 2, nearest: 1, end: true });
  });

  test("flex row reverse: the index follows the DOM order, not the screen order", () => {
    const boxes = [box(200, 0), box(100, 0), box(0, 0)];
    const reverse = { axis: "x", reverse: true } as const;

    expect(dropSpot(180, 25, boxes, reverse)).toEqual({ index: 1, nearest: 1, end: true });
    expect(dropSpot(120, 25, boxes, reverse)).toEqual({ index: 2, nearest: 1, end: false });
  });

  test("flex column: after the nearest child below its center", () => {
    const boxes = [box(0, 0), box(0, 50)];

    expect(dropSpot(10, 80, boxes, COLUMN)).toEqual({ index: 2, nearest: 1, end: true });
    expect(dropSpot(10, 60, boxes, COLUMN)).toEqual({ index: 1, nearest: 1, end: false });
  });

  test("flex column reverse: after the nearest child above its center, before it below", () => {
    const boxes = [box(0, 50), box(0, 0)];
    const reverse = { axis: "y", reverse: true } as const;

    expect(dropSpot(10, 60, boxes, reverse)).toEqual({ index: 1, nearest: 0, end: false });
    expect(dropSpot(10, 80, boxes, reverse)).toEqual({ index: 0, nearest: 0, end: true });
  });

  test("grid with auto flow row and 2 rows: a drop between 2 children of the second row", () => {
    const boxes = rowGrid(6, 3);

    expect(dropSpot(110, 75, boxes, ROW)).toEqual({ index: 4, nearest: 4, end: false });
    expect(dropSpot(190, 75, boxes, ROW)).toEqual({ index: 5, nearest: 4, end: true });
  });

  test("grid with auto flow column: after the nearest child below its center", () => {
    const boxes = columnGrid(6, 2);

    expect(dropSpot(150, 90, boxes, COLUMN)).toEqual({ index: 4, nearest: 3, end: true });
  });

  test("flex row with 2 lines: a drop on the second line does not count the first line", () => {
    const boxes = [box(0, 0), box(100, 0), box(200, 0), box(0, 60), box(100, 60)];

    expect(dropSpot(160, 100, boxes, ROW)).toEqual({ index: 5, nearest: 4, end: true });
    expect(dropSpot(20, 58, boxes, ROW)).toEqual({ index: 3, nearest: 3, end: false });
  });

  test("a child with no size is not the nearest, but it keeps its DOM index", () => {
    expect(dropSpot(80, 25, [box(0, 0, 0, 0), box(0, 0)], ROW)).toEqual({ index: 2, nearest: 1, end: true });
  });

  test("no child with a size gives no spot", () => {
    expect(dropSpot(0, 0, [], ROW)).toBeUndefined();
    expect(dropSpot(0, 0, [box(0, 0, 0, 0)], ROW)).toBeUndefined();
  });
});

describe("dropLayout", () => {
  test.each([
    [{ display: "flex", flexDirection: "row" }, { axis: "x", reverse: false }],
    [{ display: "flex", flexDirection: "row-reverse" }, { axis: "x", reverse: true }],
    [{ display: "inline-flex", flexDirection: "column" }, { axis: "y", reverse: false }],
    [{ display: "flex", flexDirection: "column-reverse" }, { axis: "y", reverse: true }],
    [{ display: "grid", gridAutoFlow: "dense" }, { axis: "x", reverse: false }],
    [{ display: "grid", gridAutoFlow: "column dense" }, { axis: "y", reverse: false }],
    [{ display: "block" }, { axis: "y", reverse: false }],
  ])("%j lays out on %j", (style, layout) => {
    expect(dropLayout({ flexDirection: "", gridAutoFlow: "", ...style })).toEqual(layout);
  });
});

describe("insertionLine", () => {
  test("is vertical on the left or right edge for the axis x", () => {
    expect(insertionLine(box(100, 0), "x", false)).toEqual({ left: 99, top: 0, width: 2, height: 50 });
    expect(insertionLine(box(100, 0), "x", true)).toEqual({ left: 199, top: 0, width: 2, height: 50 });
  });

  test("is horizontal on the top or bottom edge for the axis y", () => {
    expect(insertionLine(box(0, 50), "y", false)).toEqual({ left: 0, top: 49, width: 100, height: 2 });
    expect(insertionLine(box(0, 50), "y", true)).toEqual({ left: 0, top: 99, width: 100, height: 2 });
  });
});
