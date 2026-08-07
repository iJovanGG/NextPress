"use client";

import { useEffect, useRef, useState } from "react";
import type { MultiSelectPage, SelectOption } from "./types";

const SEARCH_DELAY_MS = 300;

export interface LoadedList<TOption> {
  options: TOption[];
  page: number;
  hasMore: boolean;
}

function appendPage<TOption extends SelectOption>(
  list: LoadedList<TOption> | undefined,
  page: number,
  loaded: MultiSelectPage<TOption>
): LoadedList<TOption> {
  const options = list?.options ?? [];
  const known = new Set(options.map((option) => option.value));
  return {
    options: [...options, ...loaded.options.filter((option) => !known.has(option.value))],
    page,
    hasMore: loaded.hasMore,
  };
}

// The browse list and the search results of a paged, searchable option list.
export function useSearchList<TOption extends SelectOption>(
  loadMore: (page: number) => Promise<MultiSelectPage<TOption>>,
  search: (text: string, page: number) => Promise<MultiSelectPage<TOption>>
) {
  // The text the shown results answer; empty shows the browse list.
  const [searched, setSearched] = useState("");
  // Kept through a search, so clearing it restores what was loaded.
  const [browse, setBrowse] = useState<LoadedList<TOption>>();
  const [found, setFound] = useState<LoadedList<TOption>>();
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");

  // Only the newest request may write: an older answer is stale.
  const ticket = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function run(
    request: Promise<MultiSelectPage<TOption>>,
    apply: (loaded: MultiSelectPage<TOption>) => void
  ) {
    const current = ++ticket.current;
    setStatus("loading");
    request.then(
      (loaded) => {
        if (current !== ticket.current) return;
        apply(loaded);
        setStatus("idle");
      },
      () => {
        if (current === ticket.current) setStatus("failed");
      }
    );
  }

  function loadBrowsePage(page: number, list: LoadedList<TOption> | undefined) {
    run(loadMore(page), (loaded) => setBrowse(appendPage(list, page, loaded)));
  }

  // Loads the first browse page when no list is loaded yet.
  function start() {
    if (browse === undefined && searched === "") loadBrowsePage(1, undefined);
  }

  // Drops a waiting search and any answer still on its way.
  function cancel() {
    clearTimeout(timer.current);
    ticket.current += 1;
    setStatus("idle");
  }

  // Back to the browse list, whatever was searched.
  function reset() {
    cancel();
    setSearched("");
    setFound(undefined);
    if (browse === undefined) loadBrowsePage(1, undefined);
  }

  // Searches after a pause in typing; empty text shows the browse list.
  function changeQuery(text: string) {
    const query = text.trim();
    if (query === "") {
      reset();
      return;
    }

    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setSearched(query);
      run(search(query, 1), (loaded) => setFound(appendPage(undefined, 1, loaded)));
    }, SEARCH_DELAY_MS);
  }

  function showMore() {
    if (searched === "") {
      loadBrowsePage((browse?.page ?? 0) + 1, browse);
      return;
    }
    const page = (found?.page ?? 0) + 1;
    run(search(searched, page), (loaded) => setFound(appendPage(found, page, loaded)));
  }

  return {
    shown: searched === "" ? browse : found,
    status,
    start,
    cancel,
    reset,
    changeQuery,
    showMore,
  };
}
