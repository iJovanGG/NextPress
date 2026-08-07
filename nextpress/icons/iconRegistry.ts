import { readHeroiconFile } from "./heroiconFiles";

export const WIDTH_PLACEHOLDER = "{{np-icon-width}}";
export const HEIGHT_PLACEHOLDER = "{{np-icon-height}}";
export const STROKE_PLACEHOLDER = "{{np-icon-stroke}}";
export const DEFAULT_STROKE_WIDTH = 1.5;

// The icons that a request asked for, by name. Core's own: no addon writes to it.
// On globalThis because Next evaluates a module once per graph.
declare global {
  var __NEXTPRESS_ICONS__: Map<string, string> | undefined;
}

const icons = (globalThis.__NEXTPRESS_ICONS__ ??= new Map<string, string>());

// The icons are trusted, so the code is not checked. The root loses its own
// size and takes the placeholders (an outline icon also for the stroke width), and the viewBox scales the drawing to them.
function withPlaceholders(code: string): string {
  return code
    .trim()
    .replace(/^<svg\b([^>]*)>/, (_, attributes: string) => {
      const kept = attributes
        .replace(/\s(?:width|height)="[^"]*"/g, "")
        .replace(/\sstroke-width="[^"]*"/, ` stroke-width="${STROKE_PLACEHOLDER}"`);
      return `<svg width="${WIDTH_PLACEHOLDER}" height="${HEIGHT_PLACEHOLDER}"${kept}>`;
    });
}

// The icon with size placeholders, or undefined for a name that is not in the library.
export function iconTemplate(name: string): string | undefined {
  const cached = icons.get(name);
  if (cached !== undefined) return cached;

  const file = readHeroiconFile(name);
  if (file === undefined) return undefined;

  const template = withPlaceholders(file);
  icons.set(name, template);
  return template;
}
