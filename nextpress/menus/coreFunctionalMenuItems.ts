import { isLoggedIn } from "NextPress/authentication/currentUser";
import type { FunctionalMenuItemDeclaration } from "./functionalMenuItemRegistry";

// /logout, not the api route: logout is POST only, and a menu item is a link.
export const CORE_FUNCTIONAL_MENU_ITEMS: FunctionalMenuItemDeclaration[] = [
  {
    name: "core.loginLogout",
    label: "Log in / Log out",
    function: async () =>
      (await isLoggedIn())
        ? { label: "Log out", link: "/logout", newTab: false, children: [] }
        : { label: "Log in", link: "/login", newTab: false, children: [] },
  },
];
