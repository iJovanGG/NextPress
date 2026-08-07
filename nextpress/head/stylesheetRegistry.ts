import { readFileSync, statSync } from "node:fs";
import path from "node:path";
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
import { OUTSIDE_URL } from "NextPress/head/outsideUrl.mjs";
import { withVersion } from "NextPress/head/stylesheetVersion";
import { contentHash } from "NextPress/helpers/hash";
import { withoutQuery } from "NextPress/helpers/url";
import type { PageRequestContext, RequestContext } from "NextPress/request-store/requestStore";

// A conditional stylesheet loads only when its process returns true. `url` is an
// outside URL or a path, which activation makes the addon's browser URL.
export interface StylesheetDeclaration extends HeadEntryDeclaration {
  name: string;
  type: "static" | "conditional";
  url: string;
  // The place in the cascade: a lower order comes first. The default is 0.
  order?: number;
  // "" (the default) loads on every page. "pageType:<name>" loads a client
  // stylesheet only on the pages of that page type.
  locationType?: "" | `pageType:${string}`;
  // Extra <link> attributes.
  props?: Record<string, string>;
  // Written by the compile: the files the stylesheet references.
  files?: string[];
}

// One <link> for a request.
export interface NextpressStylesheet {
  name: string;
  url: string;
  props: Record<string, string>;
}

export interface StylesheetEntry {
  name: string;
  url: string;
  conditional: boolean;
  // The registry hash, which is also the v query of the URL.
  hash: string;
}

interface RegisteredStylesheet {
  name: string;
  owner: string;
  order: number;
  // The page type of a pageType: entry. Undefined is global.
  pageType?: string;
  url: string;
  hash: string;
  // The condition of a conditional entry.
  run?: HeadProcess;
  props: Record<string, string>;
}

const PAGE_TYPE_PREFIX = "pageType:";

// Core sets these on the <link> itself. Compared without case, as HTML does.
const RESERVED_PROPS = new Set(["rel", "href", "precedence"]);

// React props that a string cannot fill, or that React drops: an event handler
// such as onload never runs.
const FORBIDDEN_PROPS = new Set(["style", "children", "dangerouslysetinnerhtml", "key", "ref"]);

export class StylesheetRegistry implements AddonRegistry {
  private stylesheets = new AddonKeyedMap<RegisteredStylesheet>();
  // The entries of each location, always in cascade order.
  private sorted: Record<HeadLocation, RegisteredStylesheet[]> = { client: [], cpanel: [] };

  // In-manifest problems first, then names another owner holds.
  findConflicts(addon: ActivatedAddon): string[] {
    const failures: string[] = [];
    const seen = new Set<string>();

    for (const entry of addon.manifest.stylesheets ?? []) {
      if (typeof entry?.name !== "string" || entry.name.trim() === "") {
        failures.push("stylesheet without a name");
        continue;
      }
      const label = `stylesheet "${entry.name}"`;

      failures.push(...locationFailures(entry, label), ...typeFailures(entry, label));
      if (entry.order !== undefined && !Number.isFinite(entry.order)) {
        failures.push(`${label}: order must be a finite number`);
      }
      failures.push(...locationTypeFailures(entry, label));
      if (typeof entry.url === "string" && !OUTSIDE_URL.test(entry.url) && !isFile(localFile(addon, entry.url))) {
        failures.push(`${label}: "${entry.url}" is not a file`);
      }
      failures.push(...propFailures(entry.props, label));

      if (seen.has(entry.name)) failures.push(`duplicate stylesheet: ${entry.name}`);
      seen.add(entry.name);

      const owner = this.stylesheets.get(entry.name)?.owner;
      if (owner && owner !== addon.key) failures.push(`${label} is already registered`);
    }

    return failures;
  }

  // Expects declarations findConflicts accepted.
  register(addon: ActivatedAddon): void {
    const entries = addon.manifest.stylesheets ?? [];
    // A second register of the same owner replaces its entries.
    this.removeNames(new Set(entries.map((entry) => entry.name)));

    for (const entry of entries) {
      const hash = stylesheetHash(addon, entry.url, entry.files ?? []);
      const registered: RegisteredStylesheet = {
        name: entry.name,
        owner: addon.key,
        order: entry.order ?? 0,
        pageType: entry.locationType ? entry.locationType.slice(PAGE_TYPE_PREFIX.length) : undefined,
        url: withVersion(entry.url, hash),
        hash,
        run: entry.type === "conditional" && entry.process ? toHeadProcess(entry.process) : undefined,
        props: entry.props ?? {},
      };
      this.stylesheets.set(addon.key, entry.name, registered);
      this.sorted[entry.location].push(registered);
    }

    // The sort is stable, so each owner keeps its declaration order. The owner
    // key and not the registration order breaks a tie, so a restart, which
    // registers the addons in another order, keeps the cascade.
    for (const location of HEAD_LOCATIONS) {
      this.sorted[location].sort(
        (a, b) => a.order - b.order || (a.owner < b.owner ? -1 : a.owner > b.owner ? 1 : 0)
      );
    }
  }

  // A removal keeps the order of the other entries, so no sort.
  unregisterAddon(addonKey: string): void {
    this.removeNames(new Set(this.stylesheets.keysFor(addonKey)));
    this.stylesheets.deleteAddon(addonKey);
  }

  private removeNames(names: Set<string>): void {
    for (const location of HEAD_LOCATIONS) {
      this.sorted[location] = this.sorted[location].filter((entry) => !names.has(entry.name));
    }
  }

  // The static entries and the conditional entries whose process returns true,
  // of one location, in cascade order. The processes run in parallel.
  async getStylesheets<L extends HeadLocation>(
    location: L,
    context: HeadContext[L]
  ): Promise<NextpressStylesheet[]> {
    const entries = this.ordered(location, (context as Partial<PageRequestContext>).page?.pageType);
    const on = await Promise.all(entries.map((entry) => entry.run === undefined || conditionOn(entry, context)));
    return entries.filter((_, index) => on[index]).map(({ name, url, props }) => ({ name, url, props }));
  }

  // Every entry of one location and page type in cascade order, also a
  // conditional entry that is off. No process runs.
  listStylesheets(location: HeadLocation, pageType?: string): StylesheetEntry[] {
    return this.ordered(location, pageType).map(({ name, url, run, hash }) => ({
      name,
      url,
      conditional: run !== undefined,
      hash,
    }));
  }

  // The global entries and the entries of the page type, as a new array made
  // before the first await, so a register or unregisterAddon during a call does
  // not change its result.
  private ordered(location: HeadLocation, pageType: string | undefined): RegisteredStylesheet[] {
    return this.sorted[location].filter((entry) => entry.pageType === undefined || entry.pageType === pageType);
  }
}

// Only true turns the stylesheet on. Only a throw is logged.
async function conditionOn(entry: RegisteredStylesheet, context: RequestContext): Promise<boolean> {
  try {
    return (await entry.run!(context)) === true;
  } catch (error) {
    console.error(`[nextpress] stylesheet "${entry.name}" from "${entry.owner}" threw`, error);
    return false;
  }
}

// The page type does not have to exist: the addon that declares it can activate later.
function locationTypeFailures(entry: StylesheetDeclaration, label: string): string[] {
  const value: unknown = entry.locationType;
  if (value === undefined || value === "") return [];
  if (typeof value !== "string" || !value.startsWith(PAGE_TYPE_PREFIX) || value === PAGE_TYPE_PREFIX) {
    return [`${label}: locationType must be "" or "pageType:<name>"`];
  }
  return entry.location === "cpanel" ? [`${label}: a cpanel stylesheet does not permit a pageType: locationType`] : [];
}

function typeFailures(entry: StylesheetDeclaration, label: string): string[] {
  if (entry.type !== "static" && entry.type !== "conditional") {
    return [`${label}: type must be "static" or "conditional"`];
  }

  const failures: string[] = [];
  if (typeof entry.url !== "string" || entry.url === "") failures.push(`${label}: a ${entry.type} stylesheet needs a url`);
  if (entry.type === "conditional") failures.push(...processFailures(entry, label));
  else if (entry.process !== undefined) failures.push(`${label}: a static stylesheet does not permit process`);
  return failures;
}

function propFailures(props: unknown, label: string): string[] {
  if (props === undefined) return [];
  if (props === null || typeof props !== "object" || Array.isArray(props)) {
    return [`${label}: props must be an object of strings`];
  }

  const failures: string[] = [];
  for (const [key, value] of Object.entries(props)) {
    const lower = key.toLowerCase();
    if (RESERVED_PROPS.has(lower)) failures.push(`${label}: props.${key} is set by core`);
    else if (FORBIDDEN_PROPS.has(lower) || lower.startsWith("on")) {
      failures.push(`${label}: props.${key} is not permitted`);
    } else if (typeof value !== "string") failures.push(`${label}: props.${key} must be a string`);
  }
  return failures;
}

// Where a local stylesheet URL is on disk: an addon file through the addon's
// file list, a core file under public/. Without its query and fragment.
function localFile(addon: ActivatedAddon, url: string): string | undefined {
  const pathname = withoutQuery(url);
  if (addon.type !== "core") return addon.files?.find((file) => file.url === pathname)?.diskPath;

  const publicDir = path.join(process.cwd(), "public");
  const file = path.join(publicDir, pathname);
  return file.startsWith(publicDir + path.sep) ? file : undefined;
}

function isFile(file: string | undefined): boolean {
  try {
    return file !== undefined && statSync(file).isFile();
  } catch {
    return false;
  }
}

// The server does not download an outside URL, so its hash is of the URL string.
function stylesheetHash(addon: ActivatedAddon, url: string, files: string[]): string {
  if (OUTSIDE_URL.test(url)) return contentHash([url]);
  return contentHash(
    [url, ...files].map((file) => {
      const diskPath = localFile(addon, file);
      if (diskPath === undefined) throw new Error(`[nextpress] stylesheet file "${file}" is not in the file list of ${addon.key}`);
      return readFileSync(diskPath);
    })
  );
}
