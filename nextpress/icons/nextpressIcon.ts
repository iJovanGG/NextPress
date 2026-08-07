import type { IconControlSetting } from "NextPress/components/input-controls/types";
import {
  DEFAULT_STROKE_WIDTH,
  HEIGHT_PLACEHOLDER,
  iconTemplate,
  STROKE_PLACEHOLDER,
  WIDTH_PLACEHOLDER,
} from "./iconRegistry";

export type { IconControlSetting };

const DEFAULT_SIZE = 24;

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// A stored value is not always checked on read, so a size that is not whole pixels takes the default.
function pixels(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 ? value : DEFAULT_SIZE;
}

// Only an outline icon draws with a stroke, so a solid icon ignores the stroke width.
function strokeWidth(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : DEFAULT_STROKE_WIDTH;
}

function withColor(svg: string, color: unknown): string {
  if (typeof color !== "string" || color === "") return svg;
  // A function, so a $ in the color is not read as a replacement pattern.
  return svg.replace(/^<svg\b/, () => `<svg style="color: ${escapeAttribute(color)}"`);
}

// The SVG code of the icon, or "" when there is no icon to show.
export function nextpressIcon(setting: IconControlSetting | undefined): string {
  if (typeof setting !== "object" || setting === null) return "";
  if (typeof setting.name !== "string") return "";

  const template = iconTemplate(setting.name);
  if (template === undefined) return "";

  const sized = template
    .replace(WIDTH_PLACEHOLDER, String(pixels(setting.width)))
    .replace(HEIGHT_PLACEHOLDER, String(pixels(setting.height)))
    .replace(STROKE_PLACEHOLDER, String(strokeWidth(setting.strokeWidth)));
  return withColor(sized, setting.color);
}
