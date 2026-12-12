"use client";

import { useCallback, useRef, useState } from "react";
import { ChevronDownIcon, MenuIcon } from "NextPress/cpanel-components/icons";
import { useSidebar } from "./SidebarContext";
import { useDismiss } from "NextPress/cpanel-components/useDismiss";
import { itemClasses, UserMenuPanel, type CpanelUser } from "NextPress/cpanel-components/UserMenu";
import ThemeToggleButton from "NextPress/cpanel-components/theme/ThemeToggleButton";

export default function AdminHeader({ user }: { user: CpanelUser }) {
  const { toggle } = useSidebar();

  return (
    <header className="flex shrink-0 items-center justify-between gap-4 border-b border-gray-200 bg-white px-4 py-2 md:px-6 dark:border-gray-800 dark:bg-gray-900">
      <button
        type="button"
        onClick={toggle}
        aria-label="Toggle sidebar"
        className="flex size-9 items-center justify-center rounded-lg border-gray-200 text-gray-500 hover:bg-gray-100 lg:border dark:border-gray-800 dark:text-gray-400 dark:hover:bg-gray-800"
      >
        <MenuIcon className="size-5" />
      </button>

      <UserDropdown user={user} />
    </header>
  );
}

function UserDropdown({ user }: { user: CpanelUser }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, close);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex h-9 items-center rounded-lg px-2 text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5"
      >
        <span className="mr-1 max-w-40 truncate text-theme-sm font-medium">
          {user.name || user.email}
        </span>
        <ChevronDownIcon
          className={`size-5 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <UserMenuPanel
          user={user}
          modeToggle={<ThemeToggleButton className={itemClasses} />}
          onNavigate={close}
          className="absolute right-0 mt-2.5"
        />
      )}
    </div>
  );
}
