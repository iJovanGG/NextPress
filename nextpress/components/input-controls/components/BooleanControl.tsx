"use client";

import { controlHook, type BooleanControlConfig } from "../types";

export default function BooleanControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  display,
  onChange,
}: BooleanControlConfig) {
  const on = (value ?? fallback) === true;
  // False is a value here, not an empty one: an unchecked box still posts it.
  const posted = value === undefined ? "" : JSON.stringify(value);

  // No name on the checkbox: the browser leaves an unchecked one out, so the hidden input sends the value.
  if (display === "checkbox") {
    return (
      <>
        <input
          type="checkbox"
          id={id}
          checked={on}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className={`${controlHook(styleType, "boolean")} size-4 accent-primary disabled:opacity-50`}
        />
        <input type="hidden" name={name} value={posted} />
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={on}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={`${controlHook(styleType, "boolean")} relative h-5 w-9 rounded-full transition-colors disabled:opacity-50 ${
          on ? "bg-primary" : "bg-gray-200 dark:bg-white/10"
        }`}
      >
        <span
          className={`absolute top-0.5 size-4 rounded-full bg-white shadow-theme-sm transition-all ${
            on ? "left-4.5" : "left-0.5"
          }`}
        />
      </button>
      <input type="hidden" name={name} value={posted} />
    </>
  );
}
