import { expect, test } from "vitest";
import { placePopup } from "NextPress/components/input-controls/popupPlacement";

const VIEWPORT = { width: 1000, height: 800 };
const SIZE = { width: 300, height: 400 };

// The gap to the anchor is 6px and the margin to the window edge is 8px.
function place(anchor: { top: number; bottom: number; left: number }, size = SIZE, viewport = VIEWPORT) {
  return placePopup({ anchor, size, viewport });
}

test("opens below the anchor when it fits", () => {
  expect(place({ top: 100, bottom: 130, left: 50 })).toEqual({ top: 136, left: 50, width: 300 });
});

test("opens above the anchor when it does not fit below but fits above", () => {
  expect(place({ top: 500, bottom: 530, left: 50 })).toEqual({ top: 94, left: 50, width: 300 });
});

test("opens on the side with more room, and scrolls, when it fits on neither side", () => {
  const above = place({ top: 450, bottom: 480, left: 50 }, { width: 300, height: 700 });
  expect(above).toEqual({ top: 8, left: 50, width: 300, maxHeight: 436 });

  const below = place({ top: 300, bottom: 330, left: 50 }, { width: 300, height: 700 });
  expect(below).toEqual({ top: 336, left: 50, width: 300, maxHeight: 456 });
});

test("opens below when both sides have the same room", () => {
  const placement = place({ top: 394, bottom: 406, left: 50 }, { width: 300, height: 900 });

  expect(placement.top).toBe(412);
});

test("keeps the popup inside the window on the left and on the right", () => {
  expect(place({ top: 100, bottom: 130, left: 900 }).left).toBe(692);
  expect(place({ top: 100, bottom: 130, left: -40 }).left).toBe(8);
});

test("is not wider than the window", () => {
  const placement = place({ top: 100, bottom: 130, left: 0 }, { width: 600, height: 100 }, { width: 400, height: 800 });

  expect(placement).toEqual({ top: 136, left: 8, width: 384 });
});
