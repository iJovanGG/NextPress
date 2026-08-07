import type { AddonClientComponent } from "NextPress/registries/types/clientComponents";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import { elementId } from "NextPress/addon-runtime/elementIds";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import type { ElementRegistry } from "NextPress/registries/elementRegistry";

// Client components from active addons. Deliberately separate from the element
// registry: the page builder reads that one to build its picker, and a client
// component is not something a user may drop onto a page. It exists so a
// "use client" file another addon file imports gets a bundle and a name.
//
// Keyed by the prefixed id, as the element registry is -- the two share one id
// namespace, so a collision between them is checked on the same key.

export interface RegisteredClientComponent extends AddonClientComponent {
  // The full id, "blog:poststable".
  id: string;
  // The addon key that registered it.
  owner: string;
}

export class ClientComponentRegistry implements AddonRegistry {
  private components = new AddonKeyedMap<RegisteredClientComponent>();

  constructor(private readonly elements: ElementRegistry) {}

  findConflicts(addon: ActivatedAddon): string[] {
    const conflicts: string[] = [];
    for (const component of addon.manifest.clientComponents ?? []) {
      const id = elementId(addon.name, component.name);
      const owner = this.owner(id) ?? this.elements.owner(id);
      if (owner && owner !== addon.key) {
        conflicts.push(
          `client component "${component.name}" is already registered by "${owner}"`
        );
      }
    }
    return conflicts;
  }

  register(addon: ActivatedAddon): void {
    for (const component of addon.manifest.clientComponents ?? []) {
      const id = elementId(addon.name, component.name);
      this.components.set(addon.key, id, { ...component, id, owner: addon.key });
    }
  }

  unregisterAddon(addonKey: string): void {
    this.components.deleteAddon(addonKey);
  }

  values(): RegisteredClientComponent[] {
    return this.components.values();
  }

  // Takes the prefixed id ("blog:poststable"), as the key is stored.
  get(id: string): RegisteredClientComponent | undefined {
    return this.components.get(id);
  }

  owner(id: string): string | undefined {
    return this.components.get(id)?.owner;
  }
}
