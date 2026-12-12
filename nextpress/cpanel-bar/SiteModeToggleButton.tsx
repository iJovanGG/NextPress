"use client";

import { ModeToggleItem } from "NextPress/cpanel-components/theme/ThemeToggleButton";
import { isSavedModeDark, setColorMode } from "NextPress/exports/colorMode";

// The bar's toggle changes the color mode of the site, which the bar follows too.
export default function SiteModeToggleButton({ className }: { className: string }) {
  const toggle = () => setColorMode(isSavedModeDark() ? "light" : "dark");

  return <ModeToggleItem className={className} onClick={toggle} />;
}
