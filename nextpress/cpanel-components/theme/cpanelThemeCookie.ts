// Shared by the server read and the client toggle. No cookie means the cpanel
// follows the OS.
export const CPANEL_THEME_COOKIE = "np-cpanel-theme";

export type CpanelTheme = "light" | "dark";

export function parseCpanelTheme(value: string | undefined): CpanelTheme | undefined {
  return value === "light" || value === "dark" ? value : undefined;
}

const ONE_YEAR = 60 * 60 * 24 * 365;

// At the site root, so a live page reads it too. A cookie left at /cpanel is
// deleted, because the browser sends it first and it would hide this one.
export function writeCpanelThemeCookie(theme: CpanelTheme): void {
  document.cookie = `${CPANEL_THEME_COOKIE}=; path=/cpanel; max-age=0`;
  document.cookie = `${CPANEL_THEME_COOKIE}=${theme}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}
