import { addonModuleUrl } from "NextPress/addon-runtime/addonModuleUrl";
import { parseOptionsSource } from "NextPress/page-builder/element-settings/settingsTypes";

// Thrown when the module loads but the named export is missing or not a function.
export class MissingAddonExportError extends Error {
  constructor(readonly functionName: string) {
    super(`no function export "${functionName}"`);
  }
}

// Loads the function a "file:<path>;function:<export>" source names. The file
// is the absolute path activation checked, so the import bypasses the bundler.
export async function loadAddonFunction<F extends (...args: never[]) => unknown>(
  source: string
): Promise<F> {
  const parsed = parseOptionsSource(source);
  if (!parsed) {
    throw new Error(`"${source}" must be "file:<path>;function:<export>"`);
  }

  const mod = await import(/* turbopackIgnore: true */ addonModuleUrl(parsed.file));
  const fn = mod[parsed.functionName];
  if (typeof fn !== "function") throw new MissingAddonExportError(parsed.functionName);

  return fn as F;
}
