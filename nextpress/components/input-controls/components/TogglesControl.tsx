"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { controlHook, type TogglesControlConfig } from "../types";

export default function TogglesControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  options,
  onChange,
}: TogglesControlConfig) {
  const chosen = value ?? fallback ?? [];

  const toggle = (option: string) => {
    const on = chosen.includes(option);
    const updatedSelection = options
      .map((entry) => entry.value)
      .filter((entry) => (entry === option ? !on : chosen.includes(entry)));
    onChange(updatedSelection.length === 0 ? emptiedValue({ type: "toggles" }, fallback) : updatedSelection);
  };

  return (
    <div id={id} className={`${controlHook(styleType, "toggles")} flex flex-col gap-1.5`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "toggles" }, value)} />
      {options.map((option) => {
        const on = chosen.includes(option.value);
        return (
          <label
            key={option.value}
            className={`flex items-center justify-between gap-2 ${
              styleType === "compact" ? "text-xs" : "text-sm"
            } text-gray-700 dark:text-gray-300`}
          >
            {option.label}
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label={option.label}
              disabled={disabled}
              onClick={() => toggle(option.value)}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                on ? "bg-primary" : "bg-gray-200 dark:bg-white/10"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-theme-xs transition-transform ${
                  on ? "translate-x-4" : ""
                }`}
              />
            </button>
          </label>
        );
      })}
    </div>
  );
}
