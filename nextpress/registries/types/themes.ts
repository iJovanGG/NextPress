import type { AddonPageElement } from "NextPress/registries/types/elements";
import type { DefaultFiles } from "NextPress/registries/types/defaultFiles";

// A theme's default layout for a page type. The page type may be unregistered.
export interface ThemeLayoutDefault extends DefaultFiles {
  pageType: string;
}

// A theme's default content for a special type. The special type may be unregistered.
export interface ThemeSpecialPageDefault extends DefaultFiles {
  specialPage: string;
}

// A theme's default archive layout for a taxonomy, or for core under CORE_ARCHIVE.
// The taxonomy may be unregistered.
export interface ThemeArchiveLayoutDefault extends DefaultFiles {
  taxonomy: string;
}

// A theme's header or footer: a page element with no name and no children, since
// the core Header and Footer elements place it.
export type ThemePart = Pick<
  AddonPageElement,
  "clientRenderFile" | "serverRenderFile" | "stylesheet" | "loadData"
>;

export const THEME_PART_NAMES = ["header", "footer"] as const;
export type ThemePartName = (typeof THEME_PART_NAMES)[number];

// The active theme, as the core Header and Footer elements read it.
export interface RegisteredTheme {
  name: string;
  version?: string;
  label?: string;
  header?: ThemePart;
  footer?: ThemePart;
  screenshot?: string;
}

// What the core Header and Footer elements render the active part from. Plain
// data, so the builder can fetch it through a server action.
export interface ThemePartData {
  // The part's bundle URL, the key it registers under.
  script?: string;
  stylesheet?: string;
  // Passed to the part beside its settings.
  props: Record<string, unknown>;
}
