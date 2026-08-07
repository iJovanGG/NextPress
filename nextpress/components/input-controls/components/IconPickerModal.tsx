"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import AdminButton from "NextPress/cpanel-components/AdminButton";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import type { IconList, IconListItem } from "NextPress/icons/iconListAction";
import { loadIconList } from "../iconPreviews";

type Load = { status: "loading" } | { status: "failed" } | { status: "ready"; list: IconList };

function matching(items: IconListItem[], search: string): IconListItem[] {
  return items.filter((item) => item.name.includes(search));
}

function IconGroup({
  title,
  items,
  selected,
  onPick,
}: {
  title: string;
  items: IconListItem[];
  selected: string;
  onPick: (item: IconListItem) => void;
}) {
  if (items.length === 0) return null;

  return (
    <section>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{title}</h3>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1">
        {items.map((item) => (
          <button
            key={item.name}
            type="button"
            title={item.name}
            aria-label={item.name}
            aria-pressed={item.name === selected}
            onClick={() => onPick(item)}
            className={`flex aspect-square items-center justify-center rounded-lg border text-gray-700 hover:border-primary/50 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800 ${
              item.name === selected ? "border-primary bg-primary/5" : "border-transparent"
            }`}
          >
            <span className="flex [&>svg]:size-6" dangerouslySetInnerHTML={{ __html: item.svg }} />
          </button>
        ))}
      </div>
    </section>
  );
}

// Mounted while it is open. The list comes from the cache of the tab, so a second open is quick.
export default function IconPickerModal({
  selected,
  onPick,
  onClose,
}: {
  selected: string;
  onPick: (item: IconListItem) => void;
  onClose: () => void;
}) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadIconList()
      .then((list) => {
        if (!cancelled) setLoad({ status: "ready", list });
      })
      .catch(() => {
        if (!cancelled) setLoad({ status: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const term = search.trim().toLowerCase();
  const shown = useMemo(() => {
    if (load.status !== "ready") return undefined;
    return { outline: matching(load.list.outline, term), solid: matching(load.list.solid, term) };
  }, [load, term]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose an icon"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // React bubbles through the portal, so a host modal would close too.
        event.stopPropagation();
        onClose();
      }}
      onMouseDown={(event) => {
        // Only the backdrop closes, so a drag ending outside the panel does not.
        if (event.target === event.currentTarget) onClose();
      }}
      className="nextpress-iconpicker-modal fixed inset-0 z-74 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-sm md:p-8"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-theme-xl dark:bg-gray-900">
        <div className="flex items-center gap-3 border-b border-gray-200 px-6 py-4 dark:border-gray-800">
          <input
            type="search"
            aria-label="Search icons"
            placeholder="Search icons"
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-800 outline-none focus:border-primary/50 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
          />
          <AdminButton onClick={onClose}>Close</AdminButton>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-6">
          {load.status === "loading" && <p className="text-sm text-gray-500">Loading icons…</p>}
          {load.status === "failed" && <ErrorAlert>Could not load the icons.</ErrorAlert>}
          {shown && shown.outline.length + shown.solid.length === 0 && (
            <p className="text-sm text-gray-500">No icons match.</p>
          )}
          {shown && (
            <>
              <IconGroup title="Outline" items={shown.outline} selected={selected} onPick={onPick} />
              <IconGroup title="Solid" items={shown.solid} selected={selected} onPick={onPick} />
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
