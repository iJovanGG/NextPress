import { loadAddonFunction } from "NextPress/addon-runtime/loadAddonFunction";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import { parseOptionsSource } from "NextPress/page-builder/element-settings/settingsTypes";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { PageRequestContext, TaxonomyRequestContext } from "NextPress/request-store/requestStore";
import { pageTargetType } from "NextPress/routing/routeTypes";

// Matches every target.
export const ALL_TARGET_TYPES_MARK = "*";

// How a target of a page type is written: "pageType:<name>".
const PAGE_TYPE_TARGET_PREFIX = pageTargetType("");

// One link in the cpanel bar. A process returns this, or undefined to hide it.
export interface TopbarItem {
  label: string;
  href: string;
}

export type TopbarProcess = (context: PageRequestContext | TaxonomyRequestContext) => unknown;

export interface TopbarItemDeclaration {
  // Unique across core and every addon.
  name: string;
  // A list of targets written "pageType:<name>", or "*" for every target. A
  // page type no addon declares yet is accepted: the item matches once it exists.
  targetType: string[] | typeof ALL_TARGET_TYPES_MARK;
  // `file:<path>;function:<export>`. Core passes the function itself.
  process: string | TopbarProcess;
}

interface RegisteredTopbarItem {
  name: string;
  owner: string;
  // Absent matches every target.
  targetTypes?: Set<string>;
  run: TopbarProcess;
}

function matchesEveryTarget(targetType: unknown): boolean {
  return (
    targetType === ALL_TARGET_TYPES_MARK ||
    (Array.isArray(targetType) && targetType.length === 1 && targetType[0] === ALL_TARGET_TYPES_MARK)
  );
}

function isPageTypeTarget(entry: unknown): boolean {
  return (
    typeof entry === "string" &&
    entry.startsWith(PAGE_TYPE_TARGET_PREFIX) &&
    entry.trim().length > PAGE_TYPE_TARGET_PREFIX.length
  );
}

function targetTypeFailures(targetType: unknown, label: string): string[] {
  if (matchesEveryTarget(targetType)) return [];

  if (!Array.isArray(targetType) || targetType.length === 0) {
    return [`${label}: targetType must be "*" or a list of targets`];
  }
  if (targetType.includes(ALL_TARGET_TYPES_MARK)) {
    return [`${label}: targetType may not mix "*" with other targets`];
  }
  return targetType
    .filter((entry) => !isPageTypeTarget(entry))
    .map((entry) => `${label}: targetType entry ${JSON.stringify(entry)} must be "${PAGE_TYPE_TARGET_PREFIX}<name>"`);
}

function processFailures(process: unknown, label: string): string[] {
  const valid =
    typeof process === "function" ||
    (typeof process === "string" && parseOptionsSource(process) !== undefined);
  return valid ? [] : [`${label}: process must be "file:<path>;function:<export>" or a function`];
}

// A relative path or an http(s) URL. A "//host" or "/\host" path is not
// relative: the browser reads it as another site. A tab or newline is refused
// because the browser strips it, so "/<tab>/host" would become "//host".
const SAFE_HREF = /^(\/(?![/\\])|https?:\/\/)\S*$/i;

// Undefined drops the item. Only a throw is logged as an error; a bad value is
// the author's to find, so it gets a warning naming the item.
function toItem(value: unknown, label: string): TopbarItem | undefined {
  if (value === undefined) return undefined;

  const { label: text, href } = (value ?? {}) as Partial<Record<keyof TopbarItem, unknown>>;
  if (typeof text !== "string" || text.trim() === "") {
    console.warn(`[nextpress] ${label} returned no label, so it is dropped`);
    return undefined;
  }
  if (typeof href !== "string" || !SAFE_HREF.test(href)) {
    console.warn(`[nextpress] ${label} returned an href that is not a relative path or an http(s) URL, so it is dropped`);
    return undefined;
  }
  return { label: text, href };
}

export class TopbarItemRegistry implements AddonRegistry {
  // Insertion order is registration order: core first, then each addon as it
  // activates, and each addon's items as declared.
  private items = new AddonKeyedMap<RegisteredTopbarItem>();

  findConflicts(addon: ActivatedAddon): string[] {
    const failures: string[] = [];
    const seen = new Set<string>();

    for (const entry of addon.manifest.topbarItems ?? []) {
      if (typeof entry?.name !== "string" || entry.name.trim() === "") {
        failures.push("topbar item without a name");
        continue;
      }
      const label = `topbar item "${entry.name}"`;

      failures.push(...targetTypeFailures(entry.targetType, label), ...processFailures(entry.process, label));

      if (seen.has(entry.name)) failures.push(`duplicate topbar item: "${entry.name}"`);
      seen.add(entry.name);

      const owner = this.items.get(entry.name)?.owner;
      if (owner && owner !== addon.key) failures.push(`${label} is already registered`);
    }

    return failures;
  }

  // Expects declarations findConflicts accepted.
  register(addon: ActivatedAddon): void {
    for (const entry of addon.manifest.topbarItems ?? []) {
      this.items.set(addon.key, entry.name, {
        name: entry.name,
        owner: addon.key,
        targetTypes: matchesEveryTarget(entry.targetType) ? undefined : new Set(entry.targetType as string[]),
        run:
          typeof entry.process === "function"
            ? entry.process
            : async (context) => (await loadAddonFunction<TopbarProcess>(entry.process as string))(context),
      });
    }
  }

  unregisterAddon(addonKey: string): void {
    this.items.deleteAddon(addonKey);
  }

  // The items for the page's target, in registration order. The processes run in
  // parallel; one that throws or returns a bad value loses only its own item.
  async resolve(context: PageRequestContext | TaxonomyRequestContext): Promise<TopbarItem[]> {
    // No page, no target: only the items for every target match.
    const target = "page" in context && context.page ? pageTargetType(context.page.pageType) : undefined;
    const matching = this.items
      .values()
      .filter((item) => !item.targetTypes || (target !== undefined && item.targetTypes.has(target)));

    const resolved = await Promise.all(
      matching.map(async (item) => {
        const label = `topbar item "${item.name}" from "${item.owner}"`;
        try {
          return toItem(await item.run(context), label);
        } catch (error) {
          console.error(`[nextpress] ${label} threw`, error);
          return undefined;
        }
      })
    );

    return resolved.filter((item): item is TopbarItem => item !== undefined);
  }
}
