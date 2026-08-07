import type { CpanelTheme } from "./cpanelThemeCookie";

// The cpanel-dark variant in globals-cpanel.css matches these classes. No chosen
// theme sets none, so the OS decides.
export function cpanelThemeClass(theme: CpanelTheme | undefined): string | undefined {
  if (theme === undefined) return undefined;
  return `cpanel-${theme}`;
}
