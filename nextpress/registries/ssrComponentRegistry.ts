import type { ElementRenderFn } from "NextPress/addon-runtime/componentRegistry";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import { withoutQuery } from "NextPress/helpers/url";

interface ServerBuild {
  url: string;
  // One promise per registration, so React's use() sees a stable identity.
  loading?: Promise<ElementRenderFn | undefined>;
}

// A failure is non-fatal: the component renders once its client bundle arrives.
async function importServerBuild(url: string): Promise<ElementRenderFn | undefined> {
  try {
    const mod = await import(/* turbopackIgnore: true */ url);
    return typeof mod.default === "function" ? mod.default : undefined;
  } catch (error) {
    console.warn(`[nextpress] no server build at ${url}:`, error);
    return undefined;
  }
}

// Keyed by the client bundle's URL, the key the browser registry uses; a serverOnly
// build, which has no client bundle, by its own absolute path. The key has no v query, so any version finds it.
export class SsrComponentRegistry implements AddonRegistry {
  private builds = new AddonKeyedMap<ServerBuild>();

  findConflicts(): string[] {
    return [];
  }

  register(addon: ActivatedAddon): void {
    for (const entry of addon.serverComponents ?? []) {
      this.builds.set(addon.key, withoutQuery(entry.key), { url: entry.url });
    }
  }

  unregisterAddon(addonKey: string): void {
    this.builds.deleteAddon(addonKey);
  }

  // Imports the build on the first call. Undefined when the key has no server build.
  load(key: string): Promise<ElementRenderFn | undefined> | undefined {
    const build = this.builds.get(withoutQuery(key));
    if (!build) return undefined;

    build.loading ??= importServerBuild(build.url);
    return build.loading;
  }
}
