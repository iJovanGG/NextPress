import type { SpecialPageDecl } from "./specialPageRegistry";

const ERROR_PAGE_STYLES = "special-pages/defaults/error-page.styles.json";

// Default paths are relative to the nextpress folder, core's addon folder.
export const CORE_SPECIAL_PAGES: SpecialPageDecl[] = [
  {
    name: "home",
    label: "Home",
    staticRoute: "/",
    defaultContent: { content: "special-pages/defaults/home.json", styles: "special-pages/defaults/home.styles.json" },
  },
  {
    name: "login",
    label: "Login",
    staticRoute: "/login",
    noIndex: true,
    defaultContent: { content: "special-pages/defaults/login.json", styles: "special-pages/defaults/login.styles.json" },
  },
  {
    name: "reset-password",
    label: "Reset password",
    staticRoute: "/reset-password",
    noIndex: true,
    defaultContent: {
      content: "special-pages/defaults/reset-password.json",
      styles: "special-pages/defaults/reset-password.styles.json",
    },
  },
  {
    name: "not-found",
    label: "Not found",
    staticRoute: "/not-found",
    noIndex: true,
    defaultContent: { content: "special-pages/defaults/not-found.json", styles: ERROR_PAGE_STYLES },
  },
  {
    name: "forbidden",
    label: "Forbidden",
    staticRoute: "/forbidden",
    noIndex: true,
    defaultContent: { content: "special-pages/defaults/forbidden.json", styles: ERROR_PAGE_STYLES },
  },
  {
    name: "unauthorized",
    label: "Unauthorized",
    staticRoute: "/unauthorized",
    noIndex: true,
    defaultContent: { content: "special-pages/defaults/unauthorized.json", styles: ERROR_PAGE_STYLES },
  },
];
