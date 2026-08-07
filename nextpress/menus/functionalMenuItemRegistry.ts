import {
  loadAddonFunction,
  MissingAddonExportError,
} from "NextPress/addon-runtime/loadAddonFunction";
import { parseOptionsSource } from "NextPress/page-builder/element-settings/settingsTypes";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import type { NextpressMenuItem } from "./buildMenuTree";

// A missing or empty label falls back to the one the admin typed. Null hides
// the item for this request.
export type FunctionalMenuItemResult = Omit<NextpressMenuItem, "label"> & {
  label?: string;
};

export type FunctionalMenuItemFunction = () =>
  | FunctionalMenuItemResult
  | null
  | Promise<FunctionalMenuItemResult | null>;

// `function` is "file:<path>;function:<export>", like an api action handler.
// Core passes the function itself.
export interface FunctionalMenuItemDeclaration {
  name: string;
  // Shown in the menu editor and copied into a dropped item.
  label: string;
  function: string | FunctionalMenuItemFunction;
}

export interface RegisteredFunctionalMenuItem {
  name: string;
  label: string;
  owner: string;
  run: FunctionalMenuItemFunction;
}

export class FunctionalMenuItemRegistry implements AddonRegistry {
  private items = new AddonKeyedMap<RegisteredFunctionalMenuItem>();

  // In-manifest problems first, then names another owner holds.
  findConflicts(addon: ActivatedAddon): string[] {
    const failures: string[] = [];
    const seen = new Set<string>();

    for (const item of addon.manifest.functionalMenuItems ?? []) {
      if (typeof item?.name !== "string" || item.name.trim() === "") {
        failures.push("functional menu item without a name");
        continue;
      }
      if (typeof item.label !== "string" || item.label.trim() === "") {
        failures.push(`functional menu item "${item.name}" needs a label`);
      }
      if (
        typeof item.function !== "function" &&
        (typeof item.function !== "string" || !parseOptionsSource(item.function))
      ) {
        failures.push(
          `functional menu item "${item.name}": function must be "file:<path>;function:<export>"`
        );
      }
      if (seen.has(item.name)) {
        failures.push(`duplicate functional menu item: ${item.name}`);
      }
      seen.add(item.name);

      const owner = this.items.get(item.name)?.owner;
      if (owner && owner !== addon.key) {
        failures.push(`functional menu item "${item.name}" is already registered`);
      }
    }

    return failures;
  }

  // Expects declarations findConflicts accepted.
  register(addon: ActivatedAddon): void {
    for (const item of addon.manifest.functionalMenuItems ?? []) {
      const declared = item.function;
      const run =
        typeof declared === "function"
          ? declared
          : () => runAddonFunction(item.name, declared);

      this.items.set(addon.key, item.name, {
        name: item.name,
        label: item.label,
        owner: addon.key,
        run,
      });
    }
  }

  unregisterAddon(addonKey: string): void {
    this.items.deleteAddon(addonKey);
  }

  get(name: string): RegisteredFunctionalMenuItem | undefined {
    return this.items.get(name);
  }

  values(): RegisteredFunctionalMenuItem[] {
    return this.items.values();
  }
}

// Loaded on each call; the module cache makes repeat imports cheap.
async function runAddonFunction(
  itemName: string,
  source: string
): Promise<FunctionalMenuItemResult | null> {
  let run: FunctionalMenuItemFunction;
  try {
    run = await loadAddonFunction<FunctionalMenuItemFunction>(source);
  } catch (error) {
    if (error instanceof MissingAddonExportError) {
      throw new Error(`functional menu item "${itemName}" has no export "${error.functionName}"`);
    }
    throw error;
  }

  return run();
}
