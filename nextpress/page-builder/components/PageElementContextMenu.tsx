"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MenuItem } from "./pageElementMenu";

export interface MenuPoint {
  x: number;
  y: number;
}

const EDGE = 4;

// Fixed at the mouse, and outside the canvas: its contain-layout would make the
// canvas the box of a fixed element.
export default function PageElementContextMenu({
  at,
  items,
  onClose,
}: {
  at: MenuPoint;
  items: MenuItem[];
  onClose: () => void;
}) {
  const box = useRef<HTMLUListElement>(null);
  const [place, setPlace] = useState({ left: at.x, top: at.y });

  // The size is known only after the render.
  useLayoutEffect(() => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    setPlace({
      left: Math.max(EDGE, Math.min(at.x, window.innerWidth - rect.width - EDGE)),
      top: Math.max(EDGE, Math.min(at.y, window.innerHeight - rect.height - EDGE)),
    });
  }, [at]);

  useEffect(() => {
    const closeOutside = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) onClose();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", closeOutside, true);
    document.addEventListener("keydown", closeOnEscape);
    // Captured, as a scroll does not bubble and the canvas scrolls inside its own box.
    document.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("mousedown", closeOutside, true);
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  return (
    <ul
      ref={box}
      role="menu"
      data-builder-ui=""
      style={place}
      onContextMenu={(event) => event.preventDefault()}
      className="fixed z-50 flex min-w-44 flex-col gap-0.5 rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
    >
      {items.map((item) => (
        <li key={item.label}>
          <button
            type="button"
            role="menuitem"
            disabled={item.disabledReason !== undefined}
            title={item.disabledReason}
            onClick={() => {
              onClose();
              item.run();
            }}
            className="flex w-full rounded-lg px-3 py-2 text-left text-theme-sm font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
          >
            {item.label}
          </button>
        </li>
      ))}
    </ul>
  );
}
