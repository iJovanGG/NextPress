"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

// The inner size of an element, kept current as it resizes. Undefined until
// the first measure, which runs before the first paint.
export function useElementSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<{ width: number; height: number }>();

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}
