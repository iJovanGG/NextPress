"use client";

import Link from "next/link";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ChevronDownIcon, GridIcon, MenuIcon } from "NextPress/cpanel-components/icons";
import { useDismiss } from "NextPress/cpanel-components/useDismiss";
import { itemClasses, UserMenuContent, UserMenuPanel, type CpanelUser } from "NextPress/cpanel-components/UserMenu";
import { CpanelThemeProvider, useCpanelTheme } from "NextPress/cpanel-components/theme/CpanelRoot";
import type { CpanelTheme } from "NextPress/cpanel-components/theme/cpanelThemeCookie";
import { BAR_BODY_CLASS, BAR_ID } from "./barDom";
import { fitCpanelBar } from "./fitCpanelBar";
import type { TopbarItem } from "./topbarItemRegistry";

const buttonClasses =
  "flex h-8 shrink-0 items-center gap-2 px-3 text-theme-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5";

export default function CpanelBarView({
  user,
  items,
  initialTheme,
}: {
  user: CpanelUser;
  items: TopbarItem[];
  initialTheme: CpanelTheme | undefined;
}) {
  return (
    <CpanelThemeProvider initialTheme={initialTheme}>
      <Bar user={user} items={items} />
    </CpanelThemeProvider>
  );
}

function Bar({ user, items }: { user: CpanelUser; items: TopbarItem[] }) {
  const bar = useRef<HTMLDivElement>(null);
  const { theme } = useCpanelTheme();

  // The inline script sets these before the first paint. This keeps them right
  // across client navigation, which runs no script, and after the toggle.
  useLayoutEffect(() => {
    const classes = [BAR_BODY_CLASS, theme].filter((name): name is string => Boolean(name));
    document.body.classList.add(...classes);
    return () => document.body.classList.remove(...classes);
  }, [theme]);

  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return;

    const fit = () => fitCpanelBar(element);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    // A late web font changes the item widths without resizing the bar.
    document.fonts?.ready.then(fit);
    return () => observer.disconnect();
  }, [items]);

  return (
    <div
      ref={bar}
      id={BAR_ID}
      // The inline script sets data-narrow before React hydrates.
      suppressHydrationWarning
      className="group fixed inset-x-0 top-0 z-[999999] flex h-8 items-center justify-between border-b border-gray-200 bg-white font-sans leading-none text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300"
    >
      <Link href="/cpanel/dashboard" data-np-fit className={buttonClasses}>
        <GridIcon width={16} height={16} className="size-4" />
        Control panel
      </Link>

      <nav data-np-fit className="mr-auto flex shrink-0 items-center group-data-[narrow=true]:hidden">
        {items.map((item) => (
          <Link key={`${item.label}\n${item.href}`} href={item.href} prefetch={false} className={buttonClasses}>
            {item.label}
          </Link>
        ))}
      </nav>

      <div data-np-fit className="shrink-0 group-data-[narrow=true]:hidden">
        <UserDropdown user={user} />
      </div>

      <div className="hidden group-data-[narrow=true]:block">
        <Burger user={user} items={items} />
      </div>
    </div>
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
        className={buttonClasses}
      >
        <span className="max-w-40 truncate">{user.name || user.email}</span>
        <ChevronDownIcon
          width={16}
          height={16}
          className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <UserMenuPanel user={user} onNavigate={close} className="absolute right-2 top-full mt-1" />
      )}
    </div>
  );
}

// The narrow layout's panel: the items, then the user part. It opens at the
// full width of the screen, under the bar.
function Burger({ user, items }: { user: CpanelUser; items: TopbarItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, close);

  return (
    <div ref={root}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Menu"
        className={buttonClasses}
      >
        <MenuIcon width={16} height={16} className="size-4" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute inset-x-0 top-full flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto border-b border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
        >
          {items.length > 0 && (
            <>
              <ul className="flex flex-col gap-1 pb-3">
                {items.map((item) => (
                  <li key={`${item.label}\n${item.href}`}>
                    <Link
                      href={item.href}
                      prefetch={false}
                      role="menuitem"
                      onClick={close}
                      className={itemClasses}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <hr className="mb-3 border-gray-200 dark:border-gray-800" />
            </>
          )}
          <UserMenuContent user={user} onNavigate={close} />
        </div>
      )}
    </div>
  );
}
