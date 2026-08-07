"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ClientMenuItem } from "NextPress/admin-menu/types/adminMenu";
import { ChevronDownIcon } from "NextPress/cpanel-components/icons";
import SvgIcon from "NextPress/cpanel-components/SvgIcon";

// Every item -- core, page types and addon pages alike -- arrives from
// adminMenuRegistry already sorted and already pruned to what this user may
// see. Nothing is composed here.

// The deepest item whose href prefixes the current URL. Matched on the href
// rather than the plugin name, because an addon's pages may now sit under any
// parent -- the URL no longer says which menu branch owns the screen.
function activeHref(items: ClientMenuItem[], pathname: string): string | undefined {
  let best: string | undefined;

  const walk = (nodes: ClientMenuItem[]) => {
    for (const node of nodes) {
      const href = node.href?.split("?")[0];
      if (
        href &&
        (pathname === href || pathname.startsWith(`${href}/`)) &&
        href.length > (best?.length ?? 0)
      ) {
        best = href;
      }
      walk(node.children);
    }
  };

  walk(items);
  return best;
}

// An ancestor of the active item highlights too, so a nested screen shows
// its whole branch.
function onPath(item: ClientMenuItem, active: string | undefined): boolean {
  const href = item.href?.split("?")[0];
  return (
    href !== undefined &&
    active !== undefined &&
    (active === href || active.startsWith(`${href}/`))
  );
}

const itemKey = (item: ClientMenuItem) => item.href ?? item.label;

// Every "Add New" shares /cpanel/page/builder and differs only in ?type=, so a
// link's own query must match the URL too.
function sameQuery(item: ClientMenuItem, search: URLSearchParams): boolean {
  const query = item.href?.split("?")[1];
  if (!query) return true;
  return [...new URLSearchParams(query)].every(([key, value]) => search.get(key) === value);
}

// The deepest match among a parent's children, query included.
function isActiveChild(
  child: ClientMenuItem,
  active: string | undefined,
  search: URLSearchParams
): boolean {
  return child.href?.split("?")[0] === active && sameQuery(child, search);
}

// The top-level item whose branch holds the active screen.
function activeBranch(
  items: ClientMenuItem[],
  active: string | undefined,
  search: URLSearchParams
) {
  const branch =
    items.find((item) => item.children.some((child) => isActiveChild(child, active, search))) ??
    items.find((item) => onPath(item, active));
  return branch && itemKey(branch);
}

// The menu's item list. The open submenu and the active item are worked out
// here, so every frame that shows the menu behaves the same.
export default function MenuNav({ items, wide }: { items: ClientMenuItem[]; wide: boolean }) {
  const pathname = usePathname() ?? "";
  const search = useSearchParams();
  const active = activeHref(items, pathname);

  // One submenu open at a time. Navigating opens the new screen's branch.
  const branch = activeBranch(items, active, search);
  const [open, setOpen] = useState(branch);
  const [openedFor, setOpenedFor] = useState(branch);
  if (openedFor !== branch) {
    setOpenedFor(branch);
    setOpen(branch);
  }

  return (
    <nav className="no-scrollbar flex-1 overflow-y-auto pb-6">
      <ul className="flex flex-col gap-1">
        {items.map((item) => (
          <MenuEntry
            key={itemKey(item)}
            item={item}
            active={active}
            search={search}
            current={branch === itemKey(item)}
            wide={wide}
            open={open === itemKey(item)}
            onToggle={() =>
              setOpen((current) => (current === itemKey(item) ? undefined : itemKey(item)))
            }
          />
        ))}
      </ul>
    </nav>
  );
}

// A top-level item. With children, the label stays a link to its own page and
// a separate chevron opens the submenu.
function MenuEntry({
  item,
  active,
  search,
  current,
  wide,
  open,
  onToggle,
}: {
  item: ClientMenuItem;
  active: string | undefined;
  search: URLSearchParams;
  // This branch holds the active screen.
  current: boolean;
  wide: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const on = current;
  const hasChildren = item.children.length > 0;
  const iconColour = on
    ? "text-brand-500 dark:text-white"
    : "text-gray-500 group-hover:text-gray-700 dark:text-gray-400 dark:group-hover:text-gray-300";

  const label = (
    <>
      {item.icon ? (
        <SvgIcon svg={item.icon} className={`size-6 shrink-0 ${iconColour}`} />
      ) : (
        <span
          aria-hidden="true"
          className={`flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold ${
            on
              ? "bg-brand-500 text-white dark:bg-white dark:text-black"
              : "bg-gray-100 text-gray-600 dark:bg-white/5 dark:text-gray-300"
          }`}
        >
          {item.label.charAt(0).toUpperCase()}
        </span>
      )}
      {wide && <span className="truncate">{item.label}</span>}
    </>
  );
  const labelClasses = `flex min-w-0 flex-1 items-center gap-3 px-3 py-2 ${
    wide ? "" : "justify-center"
  }`;

  return (
    <li>
      <div
        className={`group flex items-center rounded-lg text-theme-sm font-medium ${
          on
            ? "bg-brand-50 text-brand-500 dark:bg-white/10 dark:font-semibold dark:text-white"
            : "text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
        }`}
      >
        {item.href ? (
          <Link
            href={item.href}
            title={wide ? undefined : item.label}
            aria-current={active === item.href.split("?")[0] ? "page" : undefined}
            className={labelClasses}
          >
            {label}
          </Link>
        ) : (
          <button
            type="button"
            onClick={hasChildren ? onToggle : undefined}
            title={wide ? undefined : item.label}
            className={`${labelClasses} text-left`}
          >
            {label}
          </button>
        )}

        {wide && hasChildren && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${item.label}`}
            className="mr-1 flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/5"
          >
            <ChevronDownIcon
              className={`size-5 transition-transform duration-200 ${
                open ? `rotate-180 ${iconColour}` : iconColour
              }`}
            />
          </button>
        )}
      </div>

      {wide && hasChildren && (
        // Animates to the content's own height: a 0fr track collapses it.
        <div
          className={`grid transition-[grid-template-rows] duration-300 ${
            open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <ul className="ml-9 space-y-1 pt-2">
              {item.children.map((child) => (
                <SubEntry
                  key={itemKey(child)}
                  item={child}
                  on={isActiveChild(child, active, search)}
                />
              ))}
            </ul>
          </div>
        </div>
      )}
    </li>
  );
}

// Only the deepest match highlights here, so "All Pages" and its parent's
// other children do not light up together.
function SubEntry({ item, on }: { item: ClientMenuItem; on: boolean }) {
  const classes = `flex items-center rounded-lg px-3 py-2.5 text-sm font-medium ${
    on
      ? "bg-brand-50 text-brand-500 dark:bg-white/10 dark:font-semibold dark:text-white"
      : "text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
  }`;

  return (
    <li>
      {item.href ? (
        <Link href={item.href} aria-current={on ? "page" : undefined} className={classes}>
          {item.label}
        </Link>
      ) : (
        <span className={classes}>{item.label}</span>
      )}
    </li>
  );
}
