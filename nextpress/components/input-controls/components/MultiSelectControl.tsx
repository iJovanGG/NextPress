"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { useId, useRef, useState } from "react";
import {
  controlHook,
  inputClasses,
  type MultiSelectControlConfig,
  type SelectOption,
} from "../types";
import { useDismiss } from "../useDismiss";
import { useSearchList } from "../useSearchList";
import SearchListbox from "./SearchListbox";

export default function MultiSelectControl<TOption extends SelectOption>({
  name,
  id,
  value,
  default: fallback,
  placeholder,
  disabled,
  styleType,
  loadMore,
  search,
  listLabel,
  onChange,
}: MultiSelectControlConfig<TOption>) {
  const selected = value ?? fallback ?? [];
  const selectedValues = new Set(selected.map((option) => option.value));

  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const { shown, status, start, changeQuery, showMore } = useSearchList(loadMore, search);

  const container = useRef<HTMLDivElement>(null);
  const listId = useId();

  const onKeyDown = useDismiss(container, open, () => setOpen(false));

  function openList() {
    if (disabled || open) return;
    setOpen(true);
    start();
  }

  function changeText(typed: string) {
    setText(typed);
    changeQuery(typed);
  }

  function toggle(option: TOption) {
    const updatedSelection = selectedValues.has(option.value)
      ? selected.filter((entry) => entry.value !== option.value)
      : [...selected, option];
    onChange(updatedSelection.length === 0 ? emptiedValue({ type: "multiselect" }, fallback) : updatedSelection);
  }

  const compact = styleType === "compact";

  return (
    <div
      ref={container}
      onKeyDown={onKeyDown}
      className={`${controlHook(styleType, "multiselect")} relative flex flex-col gap-1`}
    >
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selected.map((option) => (
            <span
              key={option.value}
              className={`flex items-center gap-1 rounded bg-gray-100 px-1.5 py-0.5 text-gray-800 dark:bg-gray-800 dark:text-gray-200 ${
                compact ? "text-[11px]" : "text-xs"
              }`}
            >
              {option.label}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${option.label}`}
                  onClick={() => toggle(option)}
                  className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-100"
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      <input
        id={id}
        type="text"
        role="combobox"
        aria-controls={listId}
        aria-expanded={open}
        autoComplete="off"
        value={text}
        disabled={disabled}
        placeholder={placeholder ?? "Search…"}
        onFocus={openList}
        onClick={openList}
        onChange={(event) => changeText(event.target.value)}
        className={inputClasses(styleType)}
      />

      {open && (
        <SearchListbox
          id={listId}
          multiselectable
          compact={compact}
          shown={shown}
          status={status}
          onShowMore={showMore}
          renderOption={(option) => (
            <label
              key={option.value}
              className="flex cursor-pointer items-center gap-2 px-2 py-1 text-gray-900 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-800"
            >
              <input
                type="checkbox"
                checked={selectedValues.has(option.value)}
                onChange={() => toggle(option)}
              />
              {listLabel ? listLabel(option) : option.label}
            </label>
          )}
        />
      )}

      <input type="hidden" name={name} value={jsonFieldValue({ type: "multiselect" }, value)} />
    </div>
  );
}
