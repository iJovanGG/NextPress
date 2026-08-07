"use client";

import type { ReactNode } from "react";
import type { LoadedList } from "../useSearchList";
import type { SelectOption } from "../types";

interface SearchListboxProps<TOption extends SelectOption> {
  id: string;
  multiselectable?: boolean;
  compact: boolean;
  shown: LoadedList<TOption> | undefined;
  status: "idle" | "loading" | "failed";
  onShowMore: () => void;
  renderOption: (option: TOption) => ReactNode;
}

// The dropdown of a searchable option list.
export default function SearchListbox<TOption extends SelectOption>({
  id,
  multiselectable,
  compact,
  shown,
  status,
  onShowMore,
  renderOption,
}: SearchListboxProps<TOption>) {
  return (
    <div
      id={id}
      role="listbox"
      aria-multiselectable={multiselectable ? "true" : undefined}
      className={`absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded border border-gray-300 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900 ${
        compact ? "text-xs" : "text-sm"
      }`}
    >
      {shown?.options.map(renderOption)}

      {status === "idle" && shown?.options.length === 0 && (
        <p className="px-2 py-1 text-gray-400">No results.</p>
      )}
      {status === "loading" && <p className="px-2 py-1 text-gray-400">Loading…</p>}
      {status === "failed" && <p className="px-2 py-1 text-error-500">Could not load.</p>}

      {status === "idle" && shown?.hasMore && (
        <button
          type="button"
          onClick={onShowMore}
          className="w-full px-2 py-1 text-left text-primary hover:bg-gray-100 dark:text-primary/75 dark:hover:bg-gray-800"
        >
          Load more
        </button>
      )}
    </div>
  );
}
