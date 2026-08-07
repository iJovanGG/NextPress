"use client";

import { useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";

const GAP = 6;
const MARGIN = 8;

interface Placement {
  top: number;
  left: number;
  width: number;
  // Set when the popup is taller than the room: it scrolls on the Y axis.
  maxHeight?: number;
}

// Below the anchor when the popup fits there. Otherwise above the anchor if it fits there, or
// on the side with more room, where it scrolls. It stays inside the window on every side.
export function placePopup({
  anchor,
  size,
  viewport,
}: {
  anchor: { top: number; bottom: number; left: number };
  size: { width: number; height: number };
  viewport: { width: number; height: number };
}): Placement {
  const width = Math.min(size.width, viewport.width - 2 * MARGIN);
  const left = Math.max(MARGIN, Math.min(anchor.left, viewport.width - width - MARGIN));
  const roomBelow = viewport.height - anchor.bottom - GAP - MARGIN;
  const roomAbove = anchor.top - GAP - MARGIN;

  const fitsBelow = size.height <= roomBelow;
  const fitsAbove = size.height <= roomAbove;
  const below = fitsBelow || (!fitsAbove && roomBelow >= roomAbove);

  const room = below ? roomBelow : roomAbove;
  const height = Math.min(size.height, room);
  const top = below ? anchor.bottom + GAP : anchor.top - GAP - height;
  return size.height > room ? { top, left, width, maxHeight: room } : { top, left, width };
}

// The style of a popup that sits in the body, beside its anchor. The popup is measured
// once, after its first render, so it is hidden until it has a place.
export function usePopupPlacement(
  anchor: HTMLElement | null,
  popup: RefObject<HTMLElement | null>,
  width: number
): CSSProperties {
  const [placement, setPlacement] = useState<Placement>();

  useLayoutEffect(() => {
    const rect = anchor?.getBoundingClientRect();
    const height = popup.current?.getBoundingClientRect().height;
    if (!rect || height === undefined) return;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the place needs the measured size.
    setPlacement(placePopup({ anchor: rect, size: { width, height }, viewport }));
  }, [anchor, popup, width]);

  if (!placement) return { top: 0, left: 0, width, visibility: "hidden" };
  return { ...placement, overflowY: placement.maxHeight ? "auto" : undefined };
}
