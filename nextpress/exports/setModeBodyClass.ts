import { CANVAS_SCOPE } from "NextPress/components/input-controls/canvasScope";

// "device" follows the system setting: no cookie, no class.
export type ColorMode = "dark" | "light" | "device";

export const COLOR_MODE_COOKIE = "np-color-mode";

// Sent on window with the mode as detail. The builder sets its canvas from it.
export const COLOR_MODE_EVENT = "np-color-mode";

const ONE_YEAR = 60 * 60 * 24 * 365;

// The layout reads the cookie and sets the same class on the body, so the server HTML is right.
export function parseColorMode(value: string | undefined): "dark" | "light" | undefined {
  return value === "dark" || value === "light" ? value : undefined;
}

// Browser only. The saved mode, with "device" resolved to the system setting.
export function isSavedModeDark(): boolean {
  const cookie = document.cookie.match(new RegExp(`(?:^|; )${COLOR_MODE_COOKIE}=([^;]*)`))?.[1];
  const saved = parseColorMode(cookie);
  if (saved !== undefined) return saved === "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function writeCookie(mode: ColorMode) {
  if (mode === "device") {
    document.cookie = `${COLOR_MODE_COOKIE}=; path=/; max-age=0`;
    return;
  }
  document.cookie = `${COLOR_MODE_COOKIE}=${mode}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}

// The canvas box always has one of the two classes, so "device" becomes the system setting.
function setCanvasClass(mode: ColorMode) {
  const canvas = document.querySelector(`.${CANVAS_SCOPE}`);
  if (!canvas) return;
  const dark = mode === "device" ? window.matchMedia("(prefers-color-scheme: dark)").matches : mode === "dark";
  canvas.classList.remove("dark", "light");
  canvas.classList.add(dark ? "dark" : "light");
}

// Browser only. Saves the mode in a cookie and sets it on the body now. In the builder
// the canvas box takes the place of the body, so the body stays without a mode class.
export function setModeBodyClass(mode: ColorMode): void {
  writeCookie(mode);
  window.dispatchEvent(new CustomEvent(COLOR_MODE_EVENT, { detail: mode }));
  if (globalThis.__NEXTPRESS_BUILDER__ === true) {
    setCanvasClass(mode);
    return;
  }

  document.body.classList.remove("dark", "light");
  if (mode !== "device") document.body.classList.add(mode);
}
