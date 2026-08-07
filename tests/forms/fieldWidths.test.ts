import { describe, expect, test } from "vitest";
import {
  changeWidth,
  fieldSpanClasses,
  inheritedWidth,
  WIDTH_SPAN_CLASSES,
  widthsProblem,
  type FieldWidths,
} from "NextPress/forms/shared/fieldWidths";

describe("the inherited width of a container size", () => {
  test("xlarge falls back to 100%", () => {
    expect(inheritedWidth(undefined, "xlarge")).toBe(100);
    expect(inheritedWidth({}, "xlarge")).toBe(100);
  });

  test("a container size inherits from the nearest wider container size", () => {
    const widths: FieldWidths = { xlarge: 50, large: 70 };

    expect(inheritedWidth(widths, "medium")).toBe(70);
    expect(inheritedWidth(widths, "small")).toBe(70);
    expect(inheritedWidth({ xlarge: 50 }, "small")).toBe(50);
  });

  test("a narrower container size never gives its width to a wider one", () => {
    expect(inheritedWidth({ small: 20 }, "xlarge")).toBe(100);
    expect(inheritedWidth({ small: 20 }, "medium")).toBe(100);
  });

  test("the inherited width ignores the container size's own", () => {
    expect(inheritedWidth({ xlarge: 50, medium: 20 }, "medium")).toBe(50);
    expect(inheritedWidth({ medium: 20 }, "medium")).toBe(100);
  });
});

describe("change a width", () => {
  test("sets the width of one container size", () => {
    expect(changeWidth(undefined, "medium", 50)).toEqual({ medium: 50 });
    expect(changeWidth({ xlarge: 70 }, "medium", 50)).toEqual({ xlarge: 70, medium: 50 });
  });

  test("an empty width removes the entry, and the last one removes the map", () => {
    expect(changeWidth({ xlarge: 70, medium: 50 }, "medium", undefined)).toEqual({ xlarge: 70 });
    expect(changeWidth({ medium: 50 }, "medium", undefined)).toBeUndefined();
  });
});

test("each width maps to a whole number of the ten columns", () => {
  expect(WIDTH_SPAN_CLASSES).toEqual({
    100: "col-span-10",
    70: "col-span-7",
    50: "col-span-5",
    30: "col-span-3",
    20: "col-span-2",
    10: "col-span-1",
  });
});

describe("the width rule", () => {
  test("accepts the allowed widths on known container sizes", () => {
    expect(widthsProblem({ xlarge: 100, small: 10 })).toBeUndefined();
  });

  test("rejects another width, another container size, and a value that is not an object", () => {
    expect(widthsProblem({ xlarge: 60 })).toBeDefined();
    expect(widthsProblem({ xlarge: "50" })).toBeDefined();
    expect(widthsProblem({ watch: 50 })).toBeDefined();
    expect(widthsProblem([50])).toBeDefined();
    expect(widthsProblem(null)).toBeDefined();
  });
});

describe("the span classes of a field", () => {
  test("a field with no widths spans the full row", () => {
    expect(fieldSpanClasses(undefined)).toBe("col-span-10");
  });

  test("each own width adds a container query, widest first", () => {
    expect(fieldSpanClasses({ xlarge: 50, medium: 100, small: 70 })).toBe(
      "col-span-5 @max-[1025px]:col-span-10 @max-[768px]:col-span-7"
    );
  });
});
