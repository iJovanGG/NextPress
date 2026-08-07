const FALLBACK = "#000000";

export interface ParsedColor {
  // The color as #rrggbb, without the alpha.
  hex: string;
  // From 0 to 1.
  alpha: number;
  // True when the text named an alpha, for example #rrggbbaa or rgba().
  explicitAlpha: boolean;
}

// The small addition keeps 25.499999999999996, the float form of 25.5, from rounding down.
const byte = (value: number) => Math.max(0, Math.min(255, Math.round(value + 1e-9))).toString(16).padStart(2, "0");

// A channel of rgb(): a number from 0 to 255, or a percent.
const channel = (text: string) => (text.endsWith("%") ? (parseFloat(text) / 100) * 255 : parseFloat(text));

// An alpha as a number from 0 to 1, or a percent.
const alphaOf = (text: string) => Math.max(0, Math.min(1, text.endsWith("%") ? parseFloat(text) / 100 : parseFloat(text)));

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const s = Math.max(0, Math.min(100, saturation)) / 100;
  const l = Math.max(0, Math.min(100, lightness)) / 100;
  const a = s * Math.min(l, 1 - l);
  const at = (n: number) => {
    const k = (n + hue / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return `#${byte(at(0) * 255)}${byte(at(8) * 255)}${byte(at(4) * 255)}`;
}

// Reads hex (with or without #), rgb(a) and hsl(a). A color name or other text gives undefined.
export function parseColor(value: string | undefined): ParsedColor | undefined {
  const text = value?.trim();
  if (!text) return undefined;

  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text);
  if (hex) {
    const digits = hex[1].toLowerCase();
    const full = digits.length <= 4 ? [...digits].map((digit) => digit + digit).join("") : digits;
    const alphaDigits = full.length === 8 ? full.slice(6) : undefined;
    return {
      hex: `#${full.slice(0, 6)}`,
      alpha: alphaDigits ? Math.round((parseInt(alphaDigits, 16) / 255) * 100) / 100 : 1,
      explicitAlpha: alphaDigits !== undefined,
    };
  }

  const form = /^(rgba?|hsla?)\(([^)]*)\)$/i.exec(text);
  if (!form) return undefined;
  const parts = form[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return undefined;
  const alphaText = parts[3];
  const alpha = alphaText === undefined ? 1 : alphaOf(alphaText);
  if (Number.isNaN(alpha)) return undefined;

  if (form[1].toLowerCase().startsWith("rgb")) {
    const [red, green, blue] = parts.slice(0, 3).map(channel);
    if ([red, green, blue].some(Number.isNaN)) return undefined;
    return { hex: `#${byte(red)}${byte(green)}${byte(blue)}`, alpha, explicitAlpha: alphaText !== undefined };
  }
  const [hue, saturation, lightness] = parts.slice(0, 3).map(parseFloat);
  if ([hue, saturation, lightness].some(Number.isNaN)) return undefined;
  return { hex: hslToHex(((hue % 360) + 360) % 360, saturation, lightness), alpha, explicitAlpha: alphaText !== undefined };
}

// The native color input takes only #rrggbb. Any other stored form shows as its opaque color.
export function swatchColor(value: string | undefined): string {
  return parseColor(value)?.hex ?? FALLBACK;
}

// The opacity of a stored color, from 0 to 1. A color with no alpha is opaque.
export function colorAlpha(value: string | undefined): number {
  return parseColor(value)?.alpha ?? 1;
}

// A hex color with an opacity as a stored value: the hex itself when opaque, else rgba().
export function withAlpha(hex: string, alpha: number): string {
  const parsed = parseColor(hex);
  const base = parsed?.hex ?? FALLBACK;
  const opacity = Math.max(0, Math.min(1, alpha));
  if (opacity >= 1) return base;
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(base.slice(start, start + 2), 16));
  return `rgba(${red}, ${green}, ${blue}, ${Math.round(opacity * 100) / 100})`;
}

// Hue in degrees from 0 to 360. Saturation and value in percent.
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export function hexToHsv(hex: string): Hsv {
  const base = parseColor(hex)?.hex ?? FALLBACK;
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(base.slice(start, start + 2), 16) / 255);
  const max = Math.max(red, green, blue);
  const delta = max - Math.min(red, green, blue);
  let h = 0;
  if (delta !== 0) {
    if (max === red) h = ((green - blue) / delta) % 6;
    else if (max === green) h = (blue - red) / delta + 2;
    else h = (red - green) / delta + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max === 0 ? 0 : (delta / max) * 100, v: max * 100 };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const saturation = Math.max(0, Math.min(100, s)) / 100;
  const value = Math.max(0, Math.min(100, v)) / 100;
  const at = (n: number) => {
    const k = (n + h / 60) % 6;
    return value - value * saturation * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${byte(at(5) * 255)}${byte(at(3) * 255)}${byte(at(1) * 255)}`;
}
