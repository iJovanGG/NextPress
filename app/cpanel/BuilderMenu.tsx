"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { ClientMenuItem } from "NextPress/admin-menu/types/adminMenu";
import { MenuIcon, UserCircleIcon } from "NextPress/cpanel-components/icons";
import { useExitLinkGuard } from "NextPress/page-builder/exitGuard";
import MenuNav from "./MenuNav";
import { useDismiss } from "NextPress/cpanel-components/useDismiss";
import { itemClasses, UserMenuPanel, type CpanelUser } from "NextPress/cpanel-components/UserMenu";
import ThemeToggleButton from "NextPress/cpanel-components/theme/ThemeToggleButton";

// The page builder's menu: an icon rail that opens over the page, never beside
// it, so the canvas keeps its width. The wrapper holds the rail's place in the
// row; the aside inside grows over the page. z-70 puts both above the page, and
// the builder's modals (z-72 and up, portalled into <body>) cover them.
export default function BuilderMenu({
  items,
  user,
}: {
  items: ClientMenuItem[];
  user: CpanelUser;
}) {
  const [expanded, setExpanded] = useState(false);
  const guardLinks = useExitLinkGuard();

  // "Add New" stays on the builder and changes only ?type=, so the query
  // counts as navigation too.
  const location = `${usePathname()}?${useSearchParams()}`;
  const [shownAt, setShownAt] = useState(location);
  if (shownAt !== location) {
    setShownAt(location);
    setExpanded(false);
  }

  useEffect(() => {
    if (!expanded) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [expanded]);

  return (
    <>
      {expanded && (
        <div
          aria-hidden="true"
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-60 bg-gray-900/50"
        />
      )}

      {/* Every way out of the builder is a link in here, so one capture
          handler covers them all. */}
      <div onClickCapture={guardLinks} className="relative z-70 w-22.5 shrink-0">
        <aside
          className={`absolute inset-y-0 left-0 flex flex-col border-r border-gray-200 bg-white px-5 text-gray-900 transition-all duration-300 ease-in-out dark:border-gray-800 dark:bg-gray-900 ${
            expanded ? "w-72.5 shadow-theme-xl" : "w-22.5"
          }`}
        >
          {/* As wide as the collapsed rail's content, so the button keeps its
              place when the menu opens. */}
          <div className="py-4">
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-expanded={expanded}
              aria-label="Toggle menu"
              className="flex h-10 w-12.5 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5"
            >
              <MenuIcon className="size-6" />
            </button>
          </div>

          <MenuNav items={items} wide={expanded} />

          <UserButton user={user} wide={expanded} />
        </aside>
      </div>
    </>
  );
}

function UserButton({ user, wide }: { user: CpanelUser; wide: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, close);

  const name = user.name || user.email;

  return (
    <div ref={root} className="relative border-t border-gray-200 py-4 dark:border-gray-800">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        title={wide ? undefined : name}
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-theme-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5 ${
          wide ? "" : "justify-center"
        }`}
      >
        <UserCircleIcon className="size-6 shrink-0 text-gray-500 dark:text-gray-400" />
        {wide && <span className="truncate">{name}</span>}
      </button>

      {/* Past the aside's padding, beside the menu rather than over it. */}
      {open && (
        <UserMenuPanel
          user={user}
          modeToggle={<ThemeToggleButton className={itemClasses} />}
          onNavigate={close}
          className="absolute bottom-4 left-full ml-8"
        />
      )}
    </div>
  );
}
