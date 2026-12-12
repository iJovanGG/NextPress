import { CANVAS_SCOPE } from "NextPress/components/input-controls/canvasScope";

// "device" follows the system setting: no cookie, no class.
export type ColorMode = "dark" | "light" | "device";

export const COLOR_MODE_COOKIE = "np-color-mode";

// Sent on window with the mode as detail. The builder sets its canvas from it.
export const COLOR_MODE_EVENT = "np-color-mode";

const ONE_YEAR = 60 * 60 * 24 * 365;

// Runs in <head> before the first paint. The server HTML has no mode class, so a cached page fits every visitor.
export const COLOR_MODE_SCRIPT = `(function(){
  var mode = document.cookie.match(/(?:^|; )${COLOR_MODE_COOKIE}=(dark|light)(?:;|$)/);
  if (mode) document.documentElement.classList.add(mode[1]);
})()`;

function parseColorMode(value: string | undefined): "dark" | "light" | undefined {
  return value === "dark" || value === "light" ? value : undefined;
}

// Browser only. Undefined for "device".
export function savedColorMode(): "dark" | "light" | undefined {
  const cookie = document.cookie.match(new RegExp(`(?:^|; )${COLOR_MODE_COOKIE}=([^;]*)`))?.[1];
  return parseColorMode(cookie);
}

// Browser only. The saved mode, with "device" resolved to the system setting.
export function isSavedModeDark(): boolean {
  const saved = savedColorMode();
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

// Browser only. Saves the mode in a cookie and sets it on <html> now. In the builder
// the canvas box takes the place of <html>, so <html> stays without a mode class.
export function setColorMode(mode: ColorMode): void {
  writeCookie(mode);
  window.dispatchEvent(new CustomEvent(COLOR_MODE_EVENT, { detail: mode }));
  if (globalThis.__NEXTPRESS_BUILDER__ === true) {
    setCanvasClass(mode);
    return;
  }

  const { classList } = document.documentElement;
  classList.remove("dark", "light");
  if (mode !== "device") classList.add(mode);
}
