import type { ContentField, SettingsValues, StyleField } from "NextPress/page-builder/element-settings/settingsTypes";
import { isSingleSvg, sanitizeSvg } from "NextPress/sanitize/markup";
import { LINK, LINK_HINT, linkAttributes, type LinkAttributes } from "./container";

// The link of an element that wraps a picture: the SVG and the icon element.
export const pictureLinkSettings: ContentField[] = [
  {
    key: "link",
    type: "text",
    label: "Link",
    regex: LINK,
    maxLength: 2048,
    description: LINK_HINT,
  },
  {
    key: "newTab",
    type: "boolean",
    label: "Open in New Tab",
    default: false,
    condition: { terms: [{ name: "link", operator: "!=", value: "" }] },
  },
];

export const svgSettings: ContentField[] = [
  {
    key: "code",
    type: "svg",
    label: "SVG Code",
    description: "One <svg> element. Unsafe code is removed when you paste and again on every render.",
    rows: 10,
    maxLength: 100000,
  },
  ...pictureLinkSettings,
  {
    key: "title",
    type: "text",
    label: "Title",
    description: "Read by screen readers. Without one, the SVG is hidden from them.",
  },
];

export const svgStyleSettings: StyleField[] = [
  {
    key: "svgWidth",
    type: "length",
    label: "Width",
    cssVariable: "--np-svg-width",
    min: 0,
    max: 10000,
  },
  {
    key: "svgColor",
    type: "color",
    label: "Color",
    cssVariable: "--np-svg-color",
    supportsDarkmode: true,
  },
  {
    key: "strokeWidth",
    type: "number",
    label: "Stroke Width",
    cssVariable: "--np-svg-stroke-width",
    min: 0,
    max: 100,
    step: 0.5,
  },
  {
    key: "align",
    type: "select",
    label: "Alignment",
    cssVariable: "--np-svg-align",
    options: [
      { value: "start", label: "Start" },
      { value: "center", label: "Center" },
      { value: "end", label: "End" },
    ],
  },
];

export const htmlSettings: ContentField[] = [
  {
    key: "code",
    type: "html",
    label: "HTML Code",
    description: "Scripts run on the live page, in document order.",
    rows: 14,
  },
];

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// The save does not check element settings, so a value that is not one <svg>
// element is treated as empty.
export function svgMarkup(settings: SettingsValues): string | null {
  const code = typeof settings.code === "string" ? settings.code : "";
  if (!isSingleSvg(code)) return null;

  const title = typeof settings.title === "string" ? settings.title.trim() : "";
  const accessible = title ? `role="img"` : `aria-hidden="true"`;
  const titleChild = title ? `<title>${escapeText(title)}</title>` : "";

  return sanitizeSvg(code)
    .trim()
    .replace(/^<svg\b([^>]*)>/, (_, attributes: string) => {
      const kept = attributes.replace(/\s(?:role|aria-hidden)="[^"]*"/g, "");
      return `<svg${kept} ${accessible}>${titleChild}`;
    });
}

export function svgLink(settings: SettingsValues): (LinkAttributes & { href: string }) | null {
  const link = linkAttributes(settings);
  return link.href ? { ...link, href: link.href } : null;
}

