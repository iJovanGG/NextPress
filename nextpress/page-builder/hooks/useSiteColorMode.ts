import { useEffect } from "react";
import { COLOR_MODE_EVENT, isSavedModeDark, type ColorMode } from "NextPress/exports/setModeBodyClass";

// The canvas follows the site's color mode: the saved one at start, then each setModeBodyClass call.
export function useSiteColorMode(setDark: (dark: boolean) => void): void {
  useEffect(() => {
    setDark(isSavedModeDark());

    const onChange = (event: Event) => {
      const mode = (event as CustomEvent<ColorMode>).detail;
      setDark(mode === "device" ? window.matchMedia("(prefers-color-scheme: dark)").matches : mode === "dark");
    };
    window.addEventListener(COLOR_MODE_EVENT, onChange);
    return () => window.removeEventListener(COLOR_MODE_EVENT, onChange);
  }, [setDark]);
}
