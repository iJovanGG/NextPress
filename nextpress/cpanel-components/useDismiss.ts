"use client";

import { useEffect, type RefObject } from "react";

// Closes a popup on a click outside `root` and on Escape.
export function useDismiss(
  open: boolean,
  root: RefObject<HTMLElement | null>,
  close: () => void
) {
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, root, close]);
}
