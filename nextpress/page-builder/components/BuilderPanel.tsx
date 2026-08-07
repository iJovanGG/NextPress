"use client";

import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import SvgIcon from "NextPress/cpanel-components/SvgIcon";
import { ChevronDownIcon } from "NextPress/cpanel-components/icons";
import { useDraggable } from "@dnd-kit/core";
import { useState, type RefObject } from "react";
import type { ElementDrag } from "../canvas/dragTypes";

export default function BuilderPanel({
  elements,
  onCollapse,
  searchRef,
}: {
  elements: SerializedPageElement[];
  onCollapse: () => void;
  searchRef?: RefObject<HTMLInputElement | null>;
}) {
  // The titles of the closed categories: every category starts open.
  const [closed, setClosed] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const searching = needle !== "";
  const matches = elements.filter((element) => element.label.toLowerCase().includes(needle));
  const categories = groupByCategory(matches);
  const toggle = (title: string) => setClosed((current) => toggled(current, title));

  return (
    <aside className="w-full">
      <div className="sticky top-0 z-10 bg-white dark:bg-gray-900">
        <div className="flex items-center justify-between gap-2 pt-3 pr-2 pb-1 pl-4">
          <span className="text-theme-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Elements
          </span>

          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse elements"
            title="Collapse elements"
            className="flex size-8 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <ChevronDownIcon className="size-5 rotate-90" />
          </button>
        </div>

        <div className="px-3 pb-2">
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search elements"
            aria-label="Search elements"
            data-builder-shortcuts=""
            className="h-9 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden dark:border-gray-800 dark:text-white/90"
          />
        </div>
      </div>

      {searching && categories.length === 0 && (
        <p className="px-4 py-2 text-sm text-gray-500 dark:text-gray-400">No elements found</p>
      )}

      {categories.map(({ title, items }) => {
        // A search shows each category that has a match, even a closed one.
        const expanded = searching || !closed.includes(title);
        return (
          <section key={title} className="px-3">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => toggle(title)}
              className="flex w-full items-center justify-between gap-2 py-2 text-left"
            >
              <span className="text-theme-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                {title}
              </span>
              <ChevronDownIcon
                className={`size-4 shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`}
              />
            </button>
            {expanded && (
              <div role="group" aria-label={title} className="grid grid-cols-2 gap-2 pb-3">
                {items.map((element) => (
                  <PanelItem key={element.id} element={element} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </aside>
  );
}

const UNCATEGORIZED = "Uncategorized";

interface Category {
  title: string;
  items: SerializedPageElement[];
}

function toggled(titles: string[], title: string): string[] {
  if (titles.includes(title)) return titles.filter((other) => other !== title);
  return [...titles, title];
}

// A to Z, with the elements that have no category last.
function compareCategories(a: Category, b: Category): number {
  if (a.title === UNCATEGORIZED) return 1;
  if (b.title === UNCATEGORIZED) return -1;
  return a.title.localeCompare(b.title);
}

function groupByCategory(elements: SerializedPageElement[]): Category[] {
  const categories: Category[] = [];
  for (const element of elements) {
    const title = element.category || UNCATEGORIZED;
    const existing = categories.find((category) => category.title === title);
    if (existing) existing.items.push(element);
    else categories.push({ title, items: [element] });
  }
  return categories.sort(compareCategories);
}

// No `touch-action: none`, so the list scrolls with touch.
function PanelItem({ element }: { element: SerializedPageElement }) {
  const { setNodeRef, listeners, attributes } = useDraggable({
    id: `panel:${element.id}`,
    data: { elementId: element.id } satisfies ElementDrag,
  });

  return (
    <button
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      type="button"
      className="flex aspect-square cursor-grab select-none flex-col items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:border-brand-300 hover:text-brand-500 active:cursor-grabbing dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-400 dark:hover:border-gray-700 dark:hover:text-white"
    >
      {element.icon ? (
        <SvgIcon svg={element.icon} className="size-6" />
      ) : (
        <svg viewBox="0 0 16 16" aria-hidden="true" className="size-6 fill-current">
          <rect x="1.5" y="3" width="13" height="3" rx="1" />
          <rect x="1.5" y="8" width="13" height="5" rx="1" opacity="0.45" />
        </svg>
      )}
      <span className="px-1 text-center text-theme-xs font-medium leading-tight">
        {element.label}
      </span>
    </button>
  );
}
