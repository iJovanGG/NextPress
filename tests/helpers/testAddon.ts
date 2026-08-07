import path from "node:path";
import { CORE_PAGE_TYPES } from "NextPress/page-types/corePageTypes";
import { COMMON_PAGE_OPTION_GROUPS, COMMON_PAGE_OPTIONS } from "NextPress/page-types/commonPageOptions";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { CORE_KEY, addonKey, type ActivatedAddon, type AddonType } from "NextPress/addons/types";
import type { CoreManifest } from "NextPress/addons/manifest";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_PAGE_ELEMENTS } from "NextPress/page-builder/elements/corePageElements";

// Core's addon folder, which its relative default paths resolve against.
export const CORE_DIR = path.resolve(process.cwd(), "nextpress");

// An addon as a registry receives it. The key is "<type>:<name>", "plugin" by
// default.
export function testAddon(
  name: string,
  manifest: Omit<CoreManifest, "name"> = {},
  options: { type?: AddonType; dir?: string } = {}
): ActivatedAddon {
  const type = options.type ?? "plugin";
  return {
    key: addonKey(type, name),
    name,
    type,
    dir: options.dir ?? process.cwd(),
    manifest: { name, ...manifest },
  };
}

// Core's page type as registerCore() adds it, without the rest of core.
export function registerCorePageTypes(): void {
  nextpressRegistries.pageTypes.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: {
      name: CORE_KEY,
      pageTypes: CORE_PAGE_TYPES,
      pageOptionGroups: COMMON_PAGE_OPTION_GROUPS,
      pageOptions: COMMON_PAGE_OPTIONS,
    },
  });
  nextpressRegistries.targetTypes.sync({ pageTypes: [CORE_PAGE_TYPE], taxonomies: [] });
}

// Core's page elements as registerCore() adds them, without the rest of core.
export function registerCorePageElements(): void {
  nextpressRegistries.elements.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: process.cwd(),
    manifest: { name: CORE_KEY, pageElements: CORE_PAGE_ELEMENTS },
  });
}
