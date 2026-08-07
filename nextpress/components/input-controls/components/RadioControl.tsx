"use client";

import { controlHook, type RadioControlConfig } from "../types";

export default function RadioControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  options,
  onChange,
}: RadioControlConfig) {
  const chosen = value ?? fallback;
  // Shown rather than silently blanked, as SelectControl does.
  const orphan =
    !disabled && chosen !== undefined && !options.some((option) => option.value === chosen)
      ? chosen
      : undefined;

  return (
    <div
      id={id}
      role="radiogroup"
      className={`${controlHook(styleType, "radio")} flex flex-col gap-1 ${
        styleType === "compact" ? "text-xs" : "text-sm"
      } text-gray-900 dark:text-gray-100`}
    >
      {orphan !== undefined && (
        <label className="flex items-center gap-2 text-gray-400">
          <input type="radio" name={name} value={orphan} checked disabled readOnly />
          {orphan} (unavailable)
        </label>
      )}
      {options.map((option) => (
        <label key={option.value} className="flex items-center gap-2">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={chosen === option.value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
