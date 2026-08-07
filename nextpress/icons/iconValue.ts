import { isIconName, PREDEFINED_ICONS } from "./predefinedIcons";

// An icon value as a manifest or a declaration writes it:
//   "icon:<name>" or a bare name -- one of PREDEFINED_ICONS;
//   "svg:<svg>...</svg>"         -- SVG code;
//   "file:<path>"                -- an addon's SVG file, which activation reads
//                                   and stores as "svg:", so it never gets here.

function predefinedIcon(name: string): string {
  if (!isIconName(name)) throw new Error(`unknown icon "${name}"`);
  return PREDEFINED_ICONS[name];
}

// Not sanitised: an addon already ships code that runs on the server and in
// the browser, so its SVG gives it nothing new.
function inlineSvg(code: string): string {
  const trimmed = code.trim();
  if (!/^<svg[\s>]/i.test(trimmed) || !/<\/svg>$/i.test(trimmed)) {
    throw new Error("an svg: icon must be one <svg> element");
  }
  return trimmed;
}

const SOURCES = [
  { prefix: "icon:", resolve: predefinedIcon },
  { prefix: "svg:", resolve: inlineSvg },
];

// The SVG code to render. Throws with the reason for an invalid value.
export function iconSvg(value: string): string {
  const source = SOURCES.find(({ prefix }) => value.startsWith(prefix));
  return source
    ? source.resolve(value.slice(source.prefix.length))
    : predefinedIcon(value);
}

// For registration, which keeps the value and reports what is wrong with it.
export function iconError(value: string): string | undefined {
  try {
    iconSvg(value);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
