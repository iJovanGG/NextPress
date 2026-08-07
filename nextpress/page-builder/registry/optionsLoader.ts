import {
  loadAddonFunction,
  MissingAddonExportError,
} from "NextPress/addon-runtime/loadAddonFunction";
import {
  parseOptionsSource,
  type SettingOption,
  type SettingOptionsSource,
} from "NextPress/page-builder/element-settings/settingsTypes";
import { MENU_NAMES_SOURCE } from "NextPress/page-builder/elements/menuList";
import { FORM_TITLES_SOURCE } from "NextPress/page-builder/elements/form";

function normalize(raw: unknown): SettingOption[] {
  if (!Array.isArray(raw)) return [];

  return raw.flatMap((entry) => {
    if (typeof entry === "string") return [{ value: entry, label: entry }];
    if (entry && typeof entry === "object") {
      const record = entry as Record<string, unknown>;
      if (record.value === undefined) return [];
      const value = String(record.value);
      return [{ value, label: String(record.label ?? value) }];
    }
    return [];
  });
}

// Each imports its query inside: the database client throws at import without a connection string.
const CORE_SOURCES: Record<string, () => Promise<SettingOption[]>> = {
  [MENU_NAMES_SOURCE]: async () => {
    const { listMenuNames } = await import("NextPress/db/queries/menus");
    return normalize(await listMenuNames());
  },
  [FORM_TITLES_SOURCE]: async () => {
    const { listFormTitles } = await import("NextPress/db/queries/forms");
    const forms = await listFormTitles();
    return forms.map(({ id, title }) => ({ value: String(id), label: title }));
  },
};

export async function loadOptions(
  source: SettingOptionsSource,
  args: Record<string, unknown> = {}
): Promise<SettingOption[]> {
  if (Array.isArray(source)) return normalize(source);

  if (Object.hasOwn(CORE_SOURCES, source)) return CORE_SOURCES[source]();

  // The file is the absolute path activation checked.
  const parsed = parseOptionsSource(source);
  if (!parsed) return [];

  try {
    const loader = await loadAddonFunction<(args: Record<string, unknown>) => unknown>(source);
    return normalize(await loader(args));
  } catch (error) {
    if (error instanceof MissingAddonExportError) {
      console.warn(
        `[nextpress] options source "${source}" has no function "${parsed.functionName}"`
      );
    } else {
      console.warn(`[nextpress] options source "${source}" failed:`, error);
    }
    return [];
  }
}
