"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LogoutIcon, UserCircleIcon } from "NextPress/cpanel-components/icons";

export interface CpanelUser {
  id: string;
  name: string;
  email: string;
}

export const itemClasses =
  "group flex items-center gap-3 rounded-lg px-3 py-2 text-theme-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300";

const itemIconClasses =
  "size-5 text-gray-500 group-hover:text-gray-700 dark:text-gray-400 dark:group-hover:text-gray-300";

// The name, the email and the user actions. The burger panel of the bar shows
// the same content under its items. The cpanel toggles its own theme, the bar the site mode.
export function UserMenuContent({
  user,
  modeToggle,
  onNavigate,
}: {
  user: CpanelUser;
  modeToggle: ReactNode;
  onNavigate: () => void;
}) {
  return (
    <>
      <div className="border-b border-gray-200 px-1 pb-3 dark:border-gray-800">
        <span className="block truncate text-theme-sm font-medium text-gray-700 dark:text-gray-400">
          {user.name}
        </span>
        <span className="mt-0.5 block truncate text-theme-xs text-gray-500 dark:text-gray-400">
          {user.email}
        </span>
      </div>

      <ul className="flex flex-col gap-1 pt-3">
        <li>{modeToggle}</li>
        <li>
          <Link
            href={`/cpanel/users/${user.id}`}
            role="menuitem"
            onClick={onNavigate}
            className={itemClasses}
          >
            <UserCircleIcon className={itemIconClasses} />
            Edit profile
          </Link>
        </li>
        <li>
          <Link href="/logout" role="menuitem" className={itemClasses}>
            <LogoutIcon className={itemIconClasses} />
            Sign out
          </Link>
        </li>
      </ul>
    </>
  );
}

// The user popup's panel. Each frame places it next to its own trigger.
export function UserMenuPanel({
  user,
  modeToggle,
  className,
  onNavigate,
}: {
  user: CpanelUser;
  modeToggle: ReactNode;
  className: string;
  onNavigate: () => void;
}) {
  return (
    <div
      role="menu"
      className={`z-50 flex w-65 flex-col rounded-2xl border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark ${className}`}
    >
      <UserMenuContent user={user} modeToggle={modeToggle} onNavigate={onNavigate} />
    </div>
  );
}
