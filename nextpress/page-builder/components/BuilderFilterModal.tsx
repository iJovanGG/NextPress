"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import {
  DangerAdminButton,
  PrimaryAdminButton,
  SecondaryAdminButton,
} from "NextPress/cpanel-components/AdminButton";
import { CloseIcon } from "NextPress/cpanel-components/icons";
import { inputClasses } from "NextPress/components/input-controls/types";
import type { CanvasFilterContext } from "NextPress/filters/filterContext";
import { validateExpression, type FilterMode, type NodeFilter } from "NextPress/filters/filterModule";
import { filterOutcome } from "NextPress/filters/filterOutcome";
import { suggestKeys } from "NextPress/filters/filterSuggestions";
import JsonView from "./JsonView";

const KNOWN_NAMES = new Set(["user", "undefined"]);

export default function BuilderFilterModal({
  filter,
  context,
  onApply,
  onClose,
}: {
  filter?: NodeFilter;
  context: CanvasFilterContext;
  // Undefined removes the filter.
  onApply: (filter: NodeFilter | undefined) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<FilterMode>(filter?.mode ?? "include");
  const [expression, setExpression] = useState(filter?.expression ?? "");

  const trimmed = expression.trim();
  const validation = trimmed === "" ? undefined : validateExpression(trimmed);
  const error = validation && "error" in validation ? validation.error : undefined;

  const [caret, setCaret] = useState(0);
  const [highlight, setHighlight] = useState(0);
  const [listClosed, setListClosed] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const caretAfterInsert = useRef<number>(undefined);

  useEffect(() => {
    if (caretAfterInsert.current === undefined) return;
    field.current?.setSelectionRange(caretAfterInsert.current, caretAfterInsert.current);
    caretAfterInsert.current = undefined;
  }, [expression]);

  const suggestions = listClosed ? undefined : suggestKeys(expression, caret, context);
  const items = suggestions?.items ?? [];

  const insert = (index: number) => {
    if (!suggestions) return;
    const item = suggestions.items[index];
    const insertedExpression = expression.slice(0, suggestions.from) + item.insert + expression.slice(caret);
    const end = suggestions.from + item.insert.length;
    caretAfterInsert.current = end;
    setExpression(insertedExpression);
    setCaret(end);
    setHighlight(0);
    setListClosed(true);
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      if (items.length === 0) return;
      // Stops the Esc from closing the dialog.
      event.stopPropagation();
      setListClosed(true);
      return;
    }
    if (items.length === 0) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlight((highlight + step + items.length) % items.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      insert(Math.min(highlight, items.length - 1));
    }
  };

  const unknownNames =
    validation && "names" in validation
      ? validation.names.filter((name) => !KNOWN_NAMES.has(name) && !Object.hasOwn(context, name))
      : [];

  const outcome =
    trimmed !== "" && validation && "names" in validation
      ? filterOutcome({ mode, expression: trimmed }, context)
      : undefined;

  const confirm = () => {
    onApply(trimmed === "" ? undefined : { mode, expression: trimmed });
    onClose();
  };

  const remove = () => {
    onApply(undefined);
    onClose();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Element filter"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      onMouseDown={(event) => {
        // Only a press on the backdrop itself closes.
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-72 flex items-center justify-center bg-gray-900/50 p-6 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-theme-xl dark:bg-gray-900">
        <div className="flex items-center justify-between gap-4 border-b border-gray-200 px-6 py-4 dark:border-gray-800">
          <span className="text-theme-xl font-semibold text-gray-800 dark:text-white/90">
            Element filter
          </span>

          <button
            type="button"
            aria-label="Close element filter"
            onClick={onClose}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
          >
            <CloseIcon className="size-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-6">
          <div className="flex flex-col gap-1.5">
            <div className="flex gap-2">
              <div className="w-32 shrink-0">
                <select
                  aria-label="Filter mode"
                  value={mode}
                  onChange={(event) => setMode(event.target.value as FilterMode)}
                  className={inputClasses("regular")}
                >
                  <option value="include">include</option>
                  <option value="omit">omit</option>
                </select>
              </div>

              <div className="relative min-w-0 flex-1">
                <input
                  type="text"
                  aria-label="Filter expression"
                  ref={field}
                  value={expression}
                  spellCheck={false}
                  autoFocus
                  autoComplete="off"
                  placeholder="user?.role === 'editor'"
                  onChange={(event) => {
                    setExpression(event.target.value);
                    setCaret(event.target.selectionStart ?? event.target.value.length);
                    setHighlight(0);
                    setListClosed(false);
                  }}
                  onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
                  onKeyDown={onInputKeyDown}
                  className={`${inputClasses("regular")} font-mono`}
                />

                {items.length > 0 && (
                  <ul
                    role="listbox"
                    aria-label="Filter context keys"
                    className="absolute inset-x-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 font-mono text-theme-xs shadow-theme-md dark:border-gray-800 dark:bg-gray-900"
                  >
                    {items.map((item, index) => (
                      <li
                        key={item.key}
                        role="option"
                        aria-selected={index === highlight}
                        // Keeps the focus in the input.
                        onMouseDown={(event) => {
                          event.preventDefault();
                          insert(index);
                        }}
                        className={`flex cursor-pointer justify-between gap-4 px-3 py-1 text-gray-800 dark:text-white/90 ${
                          index === highlight ? "bg-brand-50 dark:bg-brand-500/20" : ""
                        }`}
                      >
                        <span>{item.key}</span>
                        <span className="text-gray-500 dark:text-gray-400">{item.type}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {error && (
              <p role="alert" className="text-theme-xs text-error-500">
                {error}
              </p>
            )}

            {unknownNames.map((name) => (
              <p key={name} className="text-theme-xs text-warning-600 dark:text-warning-500">
                {"`" + name + "` is not in the current context"}
              </p>
            ))}

            {outcome && (
              <p
                aria-label="Filter result"
                className={`text-theme-xs ${"error" in outcome ? "text-error-500" : "text-gray-600 dark:text-gray-400"}`}
              >
                {"error" in outcome
                  ? `Throws for this context: ${outcome.error}. The element is omitted.`
                  : outcome.outcome === "render"
                    ? "The element renders for this context."
                    : "The element is omitted for this context."}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-400">
              Filter context
            </span>
            <pre
              aria-label="Filter context"
              className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-gray-200 bg-gray-50 p-3 font-mono text-theme-xs text-gray-800 dark:border-gray-800 dark:bg-gray-800/50 dark:text-white/90"
            >
              <JsonView value={context} />
            </pre>
          </div>
        </div>

        <div className="flex shrink-0 justify-between gap-3 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
          <DangerAdminButton onClick={remove} disabled={!filter}>
            Remove filter
          </DangerAdminButton>

          <div className="flex gap-3">
            <SecondaryAdminButton onClick={onClose}>Cancel</SecondaryAdminButton>
            <PrimaryAdminButton onClick={confirm} disabled={error !== undefined}>
              OK
            </PrimaryAdminButton>
          </div>
        </div>
      </div>
    </div>,
    window.document.body
  );
}
