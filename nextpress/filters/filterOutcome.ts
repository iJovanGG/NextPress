import type { FilterContext } from "./filterContext";
import { evaluateFilter, type NodeFilter } from "./filterModule";

export type FilterOutcome = { outcome: "render" | "omit" } | { error: string };

// A throw becomes a value, and nothing is logged.
export function filterOutcome(filter: NodeFilter, context: FilterContext | object): FilterOutcome {
  try {
    return { outcome: evaluateFilter(filter, context) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

// A filter that omits the node, or that fails, keeps it off the public page.
export function isOmitted(result: FilterOutcome | undefined): boolean {
  return result !== undefined && ("error" in result || result.outcome === "omit");
}
