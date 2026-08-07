"use client";

import { useEffect, useRef } from "react";

const SCROLL_LIMIT = 300;

// Sets data-scrolled on its header while the page is scrolled past the limit. The header then
// floats over the content, so its space stays reserved and the content does not jump.
export default function ScrollWatcher() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const header = marker.current?.closest("header");
    const wrapper = header?.closest<HTMLElement>(".np-core-header");
    if (!header || !wrapper) return;

    const update = () => {
      const scrolled = window.scrollY > SCROLL_LIMIT;
      if (scrolled === header.hasAttribute("data-scrolled")) return;
      if (scrolled) wrapper.style.setProperty("--np-header-space", `${header.offsetHeight}px`);
      header.toggleAttribute("data-scrolled", scrolled);
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return <span ref={marker} hidden />;
}
