import { describe, expect, test } from "vitest";
import { fitWithin, isRasterImage, MAX_EDGE, planPageCapture } from "NextPress/page-builder/assistant/imageSize";

describe("isRasterImage", () => {
  test.each(["image/png", "image/jpeg", "image/webp", "image/gif"])("accepts %s", (type) => {
    expect(isRasterImage(type)).toBe(true);
  });

  test.each(["image/svg+xml", "application/pdf", "text/plain", ""])("refuses %j", (type) => {
    expect(isRasterImage(type)).toBe(false);
  });
});

describe("fitWithin", () => {
  test("the longest side of a wide image lands on the limit", () => {
    expect(fitWithin(3000, 1500)).toEqual({ width: 1500, height: 750 });
  });

  test("the longest side of a tall image lands on the limit", () => {
    expect(fitWithin(1000, 4000)).toEqual({ width: 375, height: 1500 });
  });

  test("an image under the limit is not scaled up", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  test("an image exactly on the limit keeps its size", () => {
    expect(fitWithin(MAX_EDGE, 900)).toEqual({ width: MAX_EDGE, height: 900 });
  });

  test("a very thin image keeps at least one pixel on its short side", () => {
    expect(fitWithin(30000, 2)).toEqual({ width: 1500, height: 1 });
  });
});

describe("planPageCapture", () => {
  test("a short page is one part at its own size", () => {
    expect(planPageCapture(1000, 800)).toEqual({ width: 1000, parts: [{ top: 0, height: 800 }] });
  });

  test("a page of exactly 4 parts passes, each part 1500 px tall", () => {
    const plan = planPageCapture(1000, 6000);

    expect(plan).toEqual({
      width: 1000,
      parts: [0, 1500, 3000, 4500].map((top) => ({ top, height: 1500 })),
    });
  });

  test("a page that needs a fifth part is too long", () => {
    expect(planPageCapture(1000, 6001)).toBe("too long");
  });

  test("the last part holds the rest of the page", () => {
    expect(planPageCapture(1000, 2000)).toEqual({
      width: 1000,
      parts: [
        { top: 0, height: 1500 },
        { top: 1500, height: 500 },
      ],
    });
  });

  test("a wide page is scaled down first, so the parts are counted at the new height", () => {
    expect(planPageCapture(3000, 6000)).toEqual({
      width: 1500,
      parts: [
        { top: 0, height: 1500 },
        { top: 1500, height: 1500 },
      ],
    });
  });

  test("a page is not scaled up", () => {
    expect(planPageCapture(400, 300)).toEqual({ width: 400, parts: [{ top: 0, height: 300 }] });
  });
});
