import { useEffect, useState } from "react";
import { CANVAS_SCOPE } from "NextPress/components/input-controls/canvasScope";
import type { PickerColor } from "NextPress/theme-variables/pickerColorsAction";
import { parseColor } from "./colorSwatch";
import { colorVariableName } from "./typography";

export interface SiteColor extends PickerColor {
  // The value in the canvas, as the browser computes it. It can be any CSS color form.
  value: string;
}

async function readSiteColors(): Promise<SiteColor[]> {
  // Loaded here, so a form outside the builder does not pull in the action.
  const { getPickerColors } = await import("NextPress/theme-variables/pickerColorsAction");
  const declared = await getPickerColors();
  const canvas = document.querySelector(`.${CANVAS_SCOPE}`) ?? document.documentElement;
  const style = getComputedStyle(canvas);

  const colors = declared.map(({ varName, label }) => ({ varName, label, value: style.getPropertyValue(varName).trim() }));
  return colors.filter((color) => color.value !== "");
}

// The list is read once for the session. It is a promise, so a second call that comes
// while the first runs waits for the same action call.
export function loadSiteColors(): Promise<SiteColor[]> {
  globalThis.__NEXTPRESS_SITE_COLORS__ ??= readSiteColors().catch((error) => {
    globalThis.__NEXTPRESS_SITE_COLORS__ = undefined;
    throw error;
  });
  return globalThis.__NEXTPRESS_SITE_COLORS__;
}

// The list for a color control. It is empty outside the builder, and when the load fails.
export function useSiteColors(): SiteColor[] {
  const [colors, setColors] = useState<SiteColor[]>([]);
  const inBuilder = globalThis.__NEXTPRESS_BUILDER__ === true;

  useEffect(() => {
    if (!inBuilder) return;
    let cancelled = false;
    loadSiteColors().then(
      (loaded) => !cancelled && setColors(loaded),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [inBuilder]);

  return colors;
}

// A color form that parseColor cannot read, such as oklch(), as the browser converts it.
function browserHex(value: string): string | undefined {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return undefined;
  context.fillStyle = value;
  return parseColor(context.fillStyle)?.hex;
}

// The color of a var() value, from the list, as the nearest hex when the picker cannot read it.
// Any other value stays as it is. A var() that is not in the list gives undefined.
export function resolveColor(value: string | undefined, siteColors: SiteColor[]): string | undefined {
  const varName = colorVariableName(value);
  if (varName === undefined) return value;

  const resolved = siteColors.find((color) => color.varName === varName)?.value;
  if (resolved === undefined || parseColor(resolved)) return resolved;
  return browserHex(resolved) ?? resolved;
}
