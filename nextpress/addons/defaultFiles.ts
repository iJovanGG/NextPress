import { readFileSync } from "node:fs";
import path from "node:path";
import type { ActivatedAddon } from "NextPress/addons/types";
import { qualifyTree } from "NextPress/addons/qualifyTree";
import type { CanvasNode } from "NextPress/documents/tree";
import type { RegionContent } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";
import { renewContentKeys, renewTreeKeys } from "NextPress/documents/renewKeys";
import { templateCss } from "NextPress/templates/templateCss";
import type { DefaultContent, DefaultFiles, DefaultTree } from "NextPress/registries/types/defaultFiles";

// A bad default file is the addon's mistake: it counts as no default rather than
// failing every page that uses it.
function readJson(logLabel: string, file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    console.warn(`[nextpress] ${logLabel} "${file}" could not be read: ${error}`);
    return undefined;
  }
}

// Bare element ids are qualified with the addon name.
function readTree(addonName: string, logLabel: string, file: string): CanvasNode[] | undefined {
  const tree = readJson(logLabel, file);
  if (tree === undefined) return undefined;
  if (Array.isArray(tree)) return qualifyTree(addonName, tree as CanvasNode[]);
  console.warn(`[nextpress] ${logLabel} "${file}" is not an array of nodes -- ignored`);
  return undefined;
}

function qualifyRegion(addonName: string, nodes: unknown): CanvasNode[] {
  return Array.isArray(nodes) ? qualifyTree(addonName, nodes as CanvasNode[]) : [];
}

// A flat array is the first region's content; an object is content by region.
function readRegions(addonName: string, logLabel: string, file: string): RegionContent | undefined {
  const content = readJson(logLabel, file);
  if (content === undefined) return undefined;
  if (Array.isArray(content)) return qualifyTree(addonName, content as CanvasNode[]);
  if (content && typeof content === "object") {
    const regions = Object.entries(content).map(([region, nodes]) => [region, qualifyRegion(addonName, nodes)]);
    return Object.fromEntries(regions);
  }
  console.warn(`[nextpress] ${logLabel} "${file}" is not content -- ignored`);
  return undefined;
}

function readDefaultStyles(addon: ActivatedAddon, logLabel: string, files: DefaultFiles): StyleMap {
  if (!files.styles) return {};
  const file = path.resolve(addon.dir, files.styles);
  return (readJson(`${logLabel} styles`, file) as StyleMap | undefined) ?? {};
}

// The paths are relative to the addon folder; an addon's paths are already absolute.
// The nodes get new keys each time the addon registers, not the keys of the file.
export function loadDefaultTree(
  addon: ActivatedAddon,
  logLabel: string,
  files: DefaultFiles | undefined
): DefaultTree | undefined {
  if (!files?.content) return undefined;

  const tree = readTree(addon.name, `${logLabel} default`, path.resolve(addon.dir, files.content));
  if (!tree) return undefined;

  const renewed = renewTreeKeys(tree, readDefaultStyles(addon, logLabel, files));
  return { ...renewed, css: templateCss(renewed.content, renewed.styleSettings) };
}

// The paths are relative to the addon folder; an addon's paths are already absolute.
// The nodes get new keys each time the addon registers, not the keys of the file.
export function loadDefaultContent(
  addon: ActivatedAddon,
  logLabel: string,
  files: DefaultFiles | undefined
): DefaultContent | undefined {
  if (!files?.content) return undefined;

  const content = readRegions(addon.name, `${logLabel} default`, path.resolve(addon.dir, files.content));
  if (!content) return undefined;

  return renewContentKeys(content, readDefaultStyles(addon, logLabel, files));
}
