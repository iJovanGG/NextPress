import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import {
  HEAD_LOCATIONS,
  locationFailures,
  processFailures,
  toHeadProcess,
  type HeadContext,
  type HeadEntryDeclaration,
  type HeadLocation,
  type HeadProcess,
} from "NextPress/head/headEntries";
import type { RequestContext } from "NextPress/request-store/requestStore";

// Rendered as <meta {metaType}="{metaKey}" content="{metaValue}">. A process
// returns the metaValue.
export type MetaType = "name" | "property" | "http-equiv";

// A static metatag holds its metaValue. A dynamic one gets it from a process.
export interface MetaTagDeclaration extends HeadEntryDeclaration {
  type: "static" | "dynamic";
  metaType: MetaType;
  metaKey: string;
  metaValue?: string;
}

// One <meta> for a request.
export interface NextpressMetaTag {
  metaType: MetaType;
  metaKey: string;
  metaValue: string;
}

interface RegisteredMetaTag {
  metaType: MetaType;
  // As the author wrote it.
  metaKey: string;
  owner: string;
  metaValue?: string;
  run?: HeadProcess;
}

const META_TYPES: readonly MetaType[] = ["name", "property", "http-equiv"];

// Core writes description through the page metadata, and Next.js writes viewport.
const RESERVED_KEYS = new Set(["name:description", "name:viewport"]);

// Without the case of metaKey, so "Robots" and "robots" are one tag.
function typeKey(entry: { metaType: string; metaKey: string }): string {
  return `${entry.metaType}:${entry.metaKey.toLowerCase()}`;
}

function registryKey(entry: MetaTagDeclaration): string {
  return `${entry.location}:${typeKey(entry)}`;
}

function typeFailures(entry: MetaTagDeclaration, label: string): string[] {
  const failures: string[] = [];

  if (entry.type === "static") {
    if (typeof entry.metaValue !== "string" || entry.metaValue === "") {
      failures.push(`${label}: a static metatag needs a metaValue`);
    }
    if (entry.process !== undefined) failures.push(`${label}: a static metatag does not permit process`);
  } else if (entry.type === "dynamic") {
    if (entry.metaValue !== undefined) failures.push(`${label}: a dynamic metatag does not permit metaValue`);
    failures.push(...processFailures(entry, label));
  } else {
    failures.push(`${label}: type must be "static" or "dynamic"`);
  }

  return failures;
}

// Undefined drops the tag: only a non-empty string is kept. Only a throw is logged.
async function runMetaProcess(run: HeadProcess, context: RequestContext, label: string): Promise<string | undefined> {
  try {
    const result = await run(context);
    return typeof result === "string" && result !== "" ? result : undefined;
  } catch (error) {
    console.error(`[nextpress] ${label} threw`, error);
    return undefined;
  }
}

export class MetaTagRegistry implements AddonRegistry {
  private tags = new AddonKeyedMap<RegisteredMetaTag>();
  // Registry keys per location, in registration order.
  private keys: Record<HeadLocation, Set<string>> = { client: new Set(), cpanel: new Set() };

  // In-manifest problems first, then keys another owner holds.
  findConflicts(addon: ActivatedAddon): string[] {
    const failures: string[] = [];
    const seen = new Set<string>();

    for (const entry of addon.manifest.metaTags ?? []) {
      if (typeof entry?.metaKey !== "string" || entry.metaKey.trim() === "") {
        failures.push("metatag without a metaKey");
        continue;
      }
      const label = `metatag "${entry.metaType}=${entry.metaKey}"`;

      if (!META_TYPES.includes(entry.metaType)) {
        failures.push(`${label}: metaType must be "name", "property" or "http-equiv"`);
      }
      failures.push(...locationFailures(entry, label), ...typeFailures(entry, label));

      if (RESERVED_KEYS.has(typeKey(entry))) {
        failures.push(`${label} is reserved for core`);
        continue;
      }

      const key = registryKey(entry);
      if (seen.has(key)) failures.push(`duplicate metatag: "${entry.metaType}=${entry.metaKey}" in "${entry.location}"`);
      seen.add(key);

      const owner = this.tags.get(key)?.owner;
      if (owner && owner !== addon.key) failures.push(`${label} in "${entry.location}" is already registered`);
    }

    return failures;
  }

  // Expects declarations findConflicts accepted.
  register(addon: ActivatedAddon): void {
    for (const entry of addon.manifest.metaTags ?? []) {
      const key = registryKey(entry);
      this.tags.set(addon.key, key, {
        metaType: entry.metaType,
        metaKey: entry.metaKey,
        owner: addon.key,
        metaValue: entry.type === "static" ? entry.metaValue : undefined,
        run: entry.type === "dynamic" && entry.process ? toHeadProcess(entry.process) : undefined,
      });
      this.keys[entry.location].add(key);
    }
  }

  unregisterAddon(addonKey: string): void {
    for (const key of this.tags.keysFor(addonKey)) {
      for (const location of HEAD_LOCATIONS) this.keys[location].delete(key);
    }
    this.tags.deleteAddon(addonKey);
  }

  // The static entries and each process result of one location, in declaration
  // order. The processes run in parallel.
  async getMetaTags<L extends HeadLocation>(
    location: L,
    context: HeadContext[L]
  ): Promise<NextpressMetaTag[]> {
    const entries = [...this.keys[location]]
      .map((key) => this.tags.get(key))
      .filter((entry): entry is RegisteredMetaTag => entry !== undefined);

    const resolved = await Promise.all(
      entries.map(async (entry) => {
        const metaValue = entry.run
          ? await runMetaProcess(
              entry.run,
              context,
              `metatag "${entry.metaType}=${entry.metaKey}" from "${entry.owner}"`
            )
          : entry.metaValue;
        if (metaValue === undefined) return undefined;

        return { metaType: entry.metaType, metaKey: entry.metaKey, metaValue };
      })
    );

    return resolved.filter((item): item is NextpressMetaTag => item !== undefined);
  }
}
