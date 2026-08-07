import { describe, expect, test } from "vitest";
import { parallaxLayout } from "NextPress/page-builder/ParallaxObserver";

describe("parallaxLayout", () => {
  const viewport = 800;
  const box = { width: 1200, height: 500 };

  test.each([0, 0.3, 0.5, 1])("speed %s covers the box at every visible scroll position", (speed) => {
    for (const image of [
      { width: 1920, height: 1080 },
      { width: 400, height: 1600 },
    ]) {
      for (let top = -box.height; top <= viewport; top += 25) {
        const layout = parallaxLayout({ ...box, top }, image, viewport, speed);
        expect(layout.y).toBeLessThanOrEqual(1e-9);
        expect(layout.y + layout.height).toBeGreaterThanOrEqual(box.height - 1e-9);
        expect(layout.width).toBeGreaterThanOrEqual(box.width - 1e-9);
      }
    }
  });

  test("the image moves at half the scroll speed at 0.5", () => {
    const image = { width: 1920, height: 1080 };
    const before = parallaxLayout({ ...box, top: 300 }, image, viewport, 0.5);
    const after = parallaxLayout({ ...box, top: 200 }, image, viewport, 0.5);
    // The box moved up 100px, so the image moves down 50px inside it.
    expect(after.y - before.y).toBeCloseTo(50);
  });
});
