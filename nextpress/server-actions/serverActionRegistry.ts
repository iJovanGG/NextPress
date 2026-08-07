import { parseOptionsSource } from "NextPress/page-builder/element-settings/settingsTypes";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";

// The compiler writes these into the manifest; an author never does.
export interface ServerActionDeclaration {
  id: string;
  // "file:<server module>;function:<export>"
  handler: string;
}

export interface RegisteredServerAction extends ServerActionDeclaration {
  owner: string;
}

function serverActionConflicts(addon: ActivatedAddon, held: AddonKeyedMap<RegisteredServerAction>): string[] {
  const failures: string[] = [];

  for (const action of addon.manifest.serverActions ?? []) {
    if (typeof action?.id !== "string" || action.id === "") {
      failures.push("server action without an id");
      continue;
    }
    if (typeof action.handler !== "string" || !parseOptionsSource(action.handler)) {
      failures.push(`server action "${action.id}": handler must be "file:<path>;function:<export>"`);
      continue;
    }

    const owner = held.get(action.id)?.owner;
    if (owner && owner !== addon.key) failures.push(`server action "${action.id}" is already registered`);
  }

  return failures;
}

export class ServerActionRegistry implements AddonRegistry {
  private actions = new AddonKeyedMap<RegisteredServerAction>();

  findConflicts(addon: ActivatedAddon): string[] {
    return serverActionConflicts(addon, this.actions);
  }

  register(addon: ActivatedAddon): void {
    for (const action of addon.manifest.serverActions ?? []) {
      this.actions.set(addon.key, action.id, { id: action.id, handler: action.handler, owner: addon.key });
    }
  }

  unregisterAddon(addonKey: string): void {
    this.actions.deleteAddon(addonKey);
  }

  get(id: string): RegisteredServerAction | undefined {
    return this.actions.get(id);
  }
}
