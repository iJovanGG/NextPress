import { cookies } from "next/headers";
import {
  CPANEL_THEME_COOKIE,
  parseCpanelTheme,
  type CpanelTheme,
} from "./cpanelThemeCookie";

export async function cpanelTheme(): Promise<CpanelTheme | undefined> {
  return parseCpanelTheme((await cookies()).get(CPANEL_THEME_COOKIE)?.value);
}
