import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import { colorsFailures } from "./colorDeclaration.mjs";
import { COLOR_FIELDS, type ColorField } from "./variableFields";

// A color an addon adds to the Variables page. The name is the part after "--color-".
export type AddonColorDeclaration = ColorField;

export interface AddonColorGroup {
  owner: string;
  // The display name of the addon.
  label: string;
  colors: AddonColorDeclaration[];
}

const CORE_OWNER = "core";

function ownerOrder(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// The colors of the active addons. The core colors are not here: they are COLOR_FIELDS.
export class ColorRegistry implements AddonRegistry {
  private declared = new Map<string, { label: string; colors: AddonColorDeclaration[] }>();
  // What each owner keeps after the duplicates are dropped.
  private kept = new Map<string, AddonColorGroup>();
  // The dropped colors that were logged already, as "owner|name".
  private warned = new Set<string>();

  findConflicts(addon: ActivatedAddon): string[] {
    return colorsFailures(addon.manifest.colors);
  }

  register(addon: ActivatedAddon): void {
    const label = addon.manifest.label ?? addon.manifest.name;
    this.declared.set(addon.key, { label, colors: addon.manifest.colors ?? [] });
    this.resolve();
  }

  unregisterAddon(addonKey: string): void {
    this.declared.delete(addonKey);
    for (const entry of this.warned) if (entry.startsWith(`${addonKey}|`)) this.warned.delete(entry);
    this.resolve();
  }

  // One group for each addon that has colors, sorted by owner key so a restart keeps the order.
  groups(): AddonColorGroup[] {
    return [...this.kept.values()];
  }

    fields(): ColorField[] {
    return this.groups().flatMap((group) => group.colors);
  }

  // A core color wins. Between two addons, the lower owner key wins, whatever registered first.
  private resolve(): void {
    const holders = new Map<string, string>(COLOR_FIELDS.map(({ name }) => [name, CORE_OWNER]));
    this.kept = new Map();

    for (const owner of [...this.declared.keys()].sort(ownerOrder)) {
      const { label, colors } = this.declared.get(owner)!;
      const keptColors: AddonColorDeclaration[] = [];

      for (const color of colors) {
        const holder = holders.get(color.name);
        if (holder === undefined) {
          holders.set(color.name, owner);
          keptColors.push({ name: color.name, label: color.label, showInColorPicker: color.showInColorPicker });
        } else {
          this.warnDropped(color.name, owner, holder);
        }
      }

      if (keptColors.length > 0) this.kept.set(owner, { owner, label, colors: keptColors });
    }
  }

  private warnDropped(name: string, owner: string, holder: string): void {
    const entry = `${owner}|${name}`;
    if (this.warned.has(entry)) return;

    this.warned.add(entry);
    console.warn(`[nextpress] color "${name}" from "${owner}" is dropped: "${holder}" already has it`);
  }
}
