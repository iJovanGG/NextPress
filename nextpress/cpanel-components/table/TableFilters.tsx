"use client";

import { useEffect, useRef, useState } from "react";
import type { FilterField, FilterValues, SettingOption } from "./filterTypes";
import { inputClasses } from "NextPress/components/input-controls/types";

// How long typing has to stop before the query runs. Every keystroke otherwise
// writes the URL, and each write is a fetch.
const TYPING_DELAY_MS = 300;

// Only inline options are rendered. A "file:...;function:..." source names a
// server loader, which a client component cannot call -- resolving those needs
// the same loader path element settings use, and is not wired up yet.
function inlineOptions(field: FilterField): SettingOption[] {
  if (field.type !== "select") return [];
  return Array.isArray(field.options) ? field.options : [];
}

// A text or number filter. It holds its own value so the field stays typable:
// the committed value comes from the URL, which this deliberately lags behind,
// and a controlled input reading it directly would revert every keystroke.
export function DelayedInput({
  field,
  value,
  onCommit,
}: {
  field: FilterField;
  value: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);

  const minLength = field.type === "text" ? field.minLength ?? 0 : 0;
  const tooShort = (text: string) => text.trim().length > 0 && text.trim().length < minLength;
  // A text under the minimum searches for nothing, so it clears the filter.
  const settled = (text: string) => (tooShort(text) ? "" : text);

  // Kept in a ref so changing it does not restart the timer that is already
  // running -- the parent passes a new closure on every render. Assigned in an
  // effect rather than during render, which is not allowed to touch a ref.
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });

  // Follows the URL when it changes from somewhere else: the back button, or a
  // filter cleared elsewhere. Skipped while a keystroke is pending, or typing
  // would fight the value it is about to commit.
  const pending = useRef(false);
  useEffect(() => {
    if (!pending.current) setDraft(value);
  }, [value]);

  useEffect(() => {
    if (draft === value) return;

    pending.current = true;
    const timer = setTimeout(() => {
      pending.current = false;
      if (settled(draft) !== value) commit.current(settled(draft));
    }, TYPING_DELAY_MS);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- settled only reads minLength, which does not change.
  }, [draft, value]);

  return (
    <>
    <input
      type={field.type === "number" ? "number" : "search"}
      value={draft}
      placeholder={field.placeholder}
      aria-label={field.label ?? field.key}
      onChange={(event) => setDraft(event.target.value)}
      // Enter skips the wait: it says the typing is finished. Clearing the box
      // does not need a case of its own -- it is a keystroke like any other,
      // and waiting out the delay keeps the unfiltered view from flashing
      // while a still-typing user backspaces through what they wrote.
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          pending.current = false;
          if (settled(draft) !== value) commit.current(settled(draft));
        }
      }}
      className={inputClasses("regular")}
    />
    {tooShort(draft) && (
      <span role="status" className="text-xs text-warning-600 dark:text-warning-500">
        Type at least {minLength} characters to search.
      </span>
    )}
    </>
  );
}

export default function TableFilters({
  fields,
  values,
  onChange,
}: {
  fields: FilterField[];
  values: FilterValues;
  onChange: (key: string, value: string | undefined) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      {fields.map((field) => {
        const value = values[field.key] ?? "";
        const label = field.label ?? field.key;

        return (
          <label key={field.key} className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-gray-700 dark:text-gray-400">{label}</span>

            {field.type === "select" ? (
              <select
                value={value}
                onChange={(event) => onChange(field.key, event.target.value)}
                className={inputClasses("regular")}
              >
                <option value="">{field.emptyLabel ?? "All"}</option>
                {inlineOptions(field).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : field.type === "boolean" ? (
              <select
                value={value}
                onChange={(event) => onChange(field.key, event.target.value)}
                className={inputClasses("regular")}
              >
                <option value="">All</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            ) : field.type === "daterange" ? (
              <span className="flex gap-2">
                <input
                  type="date"
                  value={values[`${field.key}From`] ?? ""}
                  onChange={(event) => onChange(`${field.key}From`, event.target.value)}
                  className={inputClasses("regular")}
                />
                <input
                  type="date"
                  value={values[`${field.key}To`] ?? ""}
                  onChange={(event) => onChange(`${field.key}To`, event.target.value)}
                  className={inputClasses("regular")}
                />
              </span>
            ) : (
              <DelayedInput
                field={field}
                value={value}
                onCommit={(next) => onChange(field.key, next)}
              />
            )}
          </label>
        );
      })}
    </div>
  );
}
