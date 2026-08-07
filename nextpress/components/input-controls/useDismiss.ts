"use client";

import { useEffect, type KeyboardEvent, type RefObject } from "react";

// Closes an open popup on a click outside `container` or on Escape. Returns the
// key handler for the container.
export function useDismiss(
  container: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void
) {
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open, container, close]);

  return function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || !open) return;
    // The dialog around it closes on Escape too.
    event.stopPropagation();
    close();
  };
}
