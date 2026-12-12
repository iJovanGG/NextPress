"use client";

import { useLayoutEffect } from "react";
import { savedColorMode } from "NextPress/exports/colorMode";

// The head script sets the class in production. In development the Strict Mode remount resets
// the attributes of <html>, so the class is set again here, before the cpanel can remove it.
export default function ColorModeRestore() {
  useLayoutEffect(() => {
    const mode = savedColorMode();
    if (mode) document.documentElement.classList.add(mode);
  }, []);

  return null;
}
