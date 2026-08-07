import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const SOLID_SUFFIX = "-solid";

type HeroiconStyle = "outline" | "solid";

export interface HeroiconFile {
  name: string;
  svg: string;
}

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function styleDirectory(style: HeroiconStyle): string {
  return path.join(process.cwd(), "node_modules", "heroicons", "24", style);
}

// An outline icon is named after its file, a solid icon adds "-solid".
function iconPath(name: string): string | undefined {
  if (!NAME.test(name)) return undefined;

  const solid = name.endsWith(SOLID_SUFFIX);
  const file = solid ? name.slice(0, -SOLID_SUFFIX.length) : name;
  return path.join(styleDirectory(solid ? "solid" : "outline"), `${file}.svg`);
}

// The SVG file of a Heroicons icon, or undefined when the name is not one.
export function readHeroiconFile(name: string): string | undefined {
  const file = iconPath(name);
  if (file === undefined) return undefined;

  try {
    return readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  } catch {
    return undefined;
  }
}

function readStyle(style: HeroiconStyle): HeroiconFile[] {
  const directory = styleDirectory(style);
  const suffix = style === "solid" ? SOLID_SUFFIX : "";

  return readdirSync(/*turbopackIgnore: true*/ directory)
    .filter((file) => file.endsWith(".svg"))
    .map((file) => file.slice(0, -".svg".length))
    .sort()
    .map((base) => ({
      name: `${base}${suffix}`,
      svg: readFileSync(/*turbopackIgnore: true*/ path.join(directory, `${base}.svg`), "utf8").trim(),
    }));
}

// Every icon of the library, as the files hold it.
export function readHeroiconLists(): { outline: HeroiconFile[]; solid: HeroiconFile[] } {
  return { outline: readStyle("outline"), solid: readStyle("solid") };
}
