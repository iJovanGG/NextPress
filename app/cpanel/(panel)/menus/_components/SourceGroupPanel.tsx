"use client";

import { useState, useTransition } from "react";
import { SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { pageTargetType } from "NextPress/routing/routeTypes";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { fetchMenuRoutes } from "../actions";
import { routeSourceItem, type MenuSourceGroup, type MenuSourceItem } from "../menuEditorTypes";
import SourceRow from "./SourceRow";

export default function SourceGroupPanel({
  group,
  checkedItems,
  onToggle,
}: {
  group: MenuSourceGroup;
  checkedItems: MenuSourceItem[];
  onToggle: (item: MenuSourceItem) => void;
}) {
  // Only the core pages start open.
  const [open, setOpen] = useState(group.key === pageTargetType(CORE_PAGE_TYPE));
  const [items, setItems] = useState(group.items);
  const [hasMore, setHasMore] = useState(group.hasMore);
  const [page, setPage] = useState(1);
  const [loading, startLoading] = useTransition();

  function loadMore() {
    startLoading(async () => {
      const result = await fetchMenuRoutes(group.key, page + 1);
      // Skips routes already shown, in case a save shifted the pages between loads.
      setItems((current) => {
        const shown = new Set(current.map((item) => item.key));
        return [
          ...current,
          ...result.routes.map(routeSourceItem).filter((item) => !shown.has(item.key)),
        ];
      });
      setHasMore(result.hasMore);
      setPage(page + 1);
    });
  }

  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <h2 className="text-sm font-medium text-gray-800 dark:text-white/90">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex w-full items-center justify-between px-4 py-3 text-left ${
            open ? "border-b border-gray-100 dark:border-gray-800" : ""
          }`}
        >
          {group.title}
          <span aria-hidden className="text-gray-400">
            {open ? "▾" : "▸"}
          </span>
        </button>
      </h2>
      {!open ? null : items.length === 0 ? (
        <p className="px-3 py-2 text-sm text-gray-500">Nothing published yet.</p>
      ) : (
        <ul className="max-h-80 overflow-y-auto">
          {items.map((item) => (
            <SourceRow
              key={item.key}
              item={item}
              checked={checkedItems.some((checked) => checked.key === item.key)}
              onToggle={() => onToggle(item)}
            />
          ))}
        </ul>
      )}
      {open && hasMore && (
        <div className="border-t border-gray-100 px-4 py-3 dark:border-gray-800">
          <SecondaryAdminButton size="sm" onClick={loadMore} disabled={loading}>
            Load more
          </SecondaryAdminButton>
        </div>
      )}
    </section>
  );
}
