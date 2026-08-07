import { loadAddonFunction } from "NextPress/addon-runtime/loadAddonFunction";
import { parseOptionsSource } from "NextPress/page-builder/element-settings/settingsTypes";
import type {
  PageRequestContext,
  RequestContext,
  TaxonomyRequestContext,
} from "NextPress/request-store/requestStore";

// What a stylesheet or metatag entry shares: where it goes, and a process that
// runs per request. Each registry has its own types.
export type HeadLocation = "client" | "cpanel";

export const HEAD_LOCATIONS: readonly HeadLocation[] = ["client", "cpanel"];

// The context the caller of getStylesheets or getMetaTags passes.
export interface HeadContext {
  client: PageRequestContext | TaxonomyRequestContext;
  cpanel: RequestContext;
}

// Any return value is checked at run time by the registry.
export type HeadProcess = (context: RequestContext) => unknown;

// `process` is "file:<path>;function:<export>". Core passes the function itself.
export interface HeadEntryDeclaration {
  location: HeadLocation;
  process?: string | HeadProcess;
}

export function locationFailures(entry: HeadEntryDeclaration, label: string): string[] {
  return HEAD_LOCATIONS.includes(entry.location) ? [] : [`${label}: location must be "client" or "cpanel"`];
}

export function processFailures(entry: HeadEntryDeclaration, label: string): string[] {
  const valid =
    typeof entry.process === "function" ||
    (typeof entry.process === "string" && parseOptionsSource(entry.process) !== undefined);
  return valid ? [] : [`${label}: process must be "file:<path>;function:<export>"`];
}

// A manifest process is loaded on each call; the module cache makes repeat
// imports cheap.
export function toHeadProcess(declared: string | HeadProcess): HeadProcess {
  if (typeof declared === "function") return declared;
  return async (context) => (await loadAddonFunction<HeadProcess>(declared))(context);
}
