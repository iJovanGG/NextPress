import type { ActivatedAddon } from "NextPress/addons/types";
import { loadDefaultTree } from "NextPress/addons/defaultFiles";
import type { DefaultTree } from "NextPress/registries/types/defaultFiles";
import type { SpecialPageDecl } from "./specialPageRegistry";

// What a special type shows while no published page holds it. The CSS is compiled once,
// when the addon registers.
export interface SpecialPageDefault extends DefaultTree {
  label: string;
}

export function loadSpecialPageDefault(
  addon: ActivatedAddon,
  entry: SpecialPageDecl
): SpecialPageDefault | undefined {
  const tree = loadDefaultTree(addon, `special page "${entry.name}"`, entry.defaultContent);
  if (!tree) return undefined;
  return { label: entry.label, ...tree };
}
