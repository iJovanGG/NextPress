"use client";

import { MoonIcon, SunIcon } from "NextPress/cpanel-components/icons";
import { useCpanelTheme } from "./CpanelRoot";

const ICON =
  "size-5 text-gray-500 group-hover:text-gray-700 dark:text-gray-400 dark:group-hover:text-gray-300";

// A menu item. The icon and label follow the dark: variant, so they are right
// before the first click even when the OS decides.
export function ModeToggleItem({ className, onClick }: { className: string; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`${className} w-full`}>
      <SunIcon className={`hidden dark:block ${ICON}`} />
      <MoonIcon className={`dark:hidden ${ICON}`} />
      <span className="hidden dark:inline">Light mode</span>
      <span className="dark:hidden">Dark mode</span>
    </button>
  );
}

export default function ThemeToggleButton({ className }: { className: string }) {
  const { theme, setTheme } = useCpanelTheme();

  const toggle = () => {
    const current =
      theme ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    setTheme(current === "dark" ? "light" : "dark");
  };

  return <ModeToggleItem className={className} onClick={toggle} />;
}
