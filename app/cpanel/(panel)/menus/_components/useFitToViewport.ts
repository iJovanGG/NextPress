"use client";

import { useEffect, useState, type RefObject } from "react";

const GAP = 16;

// The height from the element's top, or the top it sticks at, down to the
// bottom of the viewport. CSS cannot say it: the element's own offset changes
// as the page scrolls.
export function useFitToViewport(ref: RefObject<HTMLElement | null>): number | undefined {
  const [height, setHeight] = useState<number>();

  useEffect(() => {
    function measure() {
      const top = ref.current?.getBoundingClientRect().top;
      if (top === undefined) return;
      setHeight(Math.max(0, window.innerHeight - Math.max(top, GAP) - GAP));
    }

    measure();
    // Capture: the page may scroll in a container, and scroll does not bubble.
    window.addEventListener("scroll", measure, { capture: true, passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, { capture: true });
      window.removeEventListener("resize", measure);
    };
  }, [ref]);

  return height;
}
