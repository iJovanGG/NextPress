import {
  loadAddonFunction,
  MissingAddonExportError,
} from "NextPress/addon-runtime/loadAddonFunction";
import { parseOptionsSource } from "NextPress/page-builder/element-settings/settingsTypes";
import type { DocumentContext } from "NextPress/page-builder/registry/types";

// The context a loadData function receives. `params` and `searchParams` are
// empty in the builder, which has no route of its own, so a loader must treat
// them as optional rather than assume a page around it.
export interface LoadDataContext {
  settings: Record<string, unknown>;
  params: Record<string, string | string[]>;
  searchParams: Record<string, string | string[]>;
  // A loader that loads sensitive data checks for "builder" and returns simulated data instead,
  // because the builder simulates other users and pages.
  documentContext: DocumentContext;
}

// The file is the absolute path activation checked. A failure throws, so the
// caller decides what a failed element shows: the live page omits it and the
// builder shows a placeholder.
export async function loadInitialData(
  source: string,
  context: LoadDataContext
): Promise<unknown> {
  const parsed = parseOptionsSource(source);
  if (!parsed) {
    throw new Error(`loadData "${source}" must be "file:<path>;function:<export>"`);
  }

  const loader = await loadFunction(source, parsed.functionName);
  return loader(context);
}

async function loadFunction(source: string, functionName: string) {
  try {
    return await loadAddonFunction<(context: LoadDataContext) => unknown>(source);
  } catch (error) {
    if (error instanceof MissingAddonExportError) {
      throw new Error(`loadData "${source}" has no function "${functionName}"`, { cause: error });
    }
    throw error;
  }
}
