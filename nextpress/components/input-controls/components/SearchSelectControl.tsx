"use client";

import { emptiedValue } from "../emptyOf";
import { useId, useRef, useState } from "react";
import {
  controlHook,
  inputClasses,
  type SearchSelectControlConfig,
  type SelectOption,
} from "../types";
import { useDismiss } from "../useDismiss";
import { useSearchList } from "../useSearchList";
import SearchListbox from "./SearchListbox";

export default function SearchSelectControl<TOption extends SelectOption>({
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
  clearable = true,
  onChange,
}: SearchSelectControlConfig<TOption>) {
  const selected = value ?? fallback;

  const [open, setOpen] = useState(false);
  // What the user typed; the input shows the chosen label while the list is closed.
  const [text, setText] = useState("");
  const { shown, status, cancel, reset, changeQuery, showMore } = useSearchList(loadMore, search);

  const container = useRef<HTMLDivElement>(null);
  const listId = useId();

  function closeList() {
    setOpen(false);
    setText("");
    cancel();
  }

  const onKeyDown = useDismiss(container, open, closeList);

  function openList() {
    if (disabled || open) return;
    setOpen(true);
    setText("");
    // Shows the browse list, not the results of an earlier search.
    reset();
  }

  function changeText(inputText: string) {
    // A closed input shows the label, so the label is not part of what was typed.
    const typed = open || !selected ? inputText : inputText.replace(selected.label, "");
    openList();
    setText(typed);
    changeQuery(typed);
  }

  function choose(option: TOption) {
    if (option.value !== selected?.value) onChange(option);
    closeList();
  }

  const compact = styleType === "compact";

  return (
    <div
      ref={container}
      onKeyDown={onKeyDown}
      className={`${controlHook(styleType, "searchselect")} relative`}
    >
      <input
        id={id}
        type="text"
        role="combobox"
        aria-controls={listId}
        aria-expanded={open}
        autoComplete="off"
        value={open ? text : (selected?.label ?? "")}
        disabled={disabled}
        placeholder={selected?.label ?? placeholder ?? "Search…"}
        onFocus={openList}
        onClick={openList}
        onChange={(event) => changeText(event.target.value)}
        className={`${inputClasses(styleType)} ${clearable && selected && !disabled ? "pr-8" : ""}`}
      />

      {clearable && selected && !disabled && (
        <button
          type="button"
          aria-label="Clear"
          onClick={() => {
            onChange(emptiedValue({ type: "searchselect" }, fallback));
            closeList();
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-100"
        >
          ×
        </button>
      )}

      {open && (
        <SearchListbox
          id={listId}
          compact={compact}
          shown={shown}
          status={status}
          onShowMore={showMore}
          renderOption={(option) => {
            const chosen = option.value === selected?.value;
            return (
              <div
                key={option.value}
                role="option"
                aria-selected={chosen}
                onClick={() => choose(option)}
                className={`cursor-pointer px-2 py-1 text-gray-900 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-800 ${
                  chosen ? "bg-primary/10 dark:bg-gray-800" : ""
                }`}
              >
                {listLabel ? listLabel(option) : option.label}
              </div>
            );
          }}
        />
      )}

      <input type="hidden" name={name} value={value?.value ?? ""} />
    </div>
  );
}
