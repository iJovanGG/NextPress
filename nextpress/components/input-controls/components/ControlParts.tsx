"use client";

import { useState, type ReactNode } from "react";
import { LENGTH_UNITS, type LengthUnit } from "../types";

// An inherited part as placeholder text, or undefined when there is none.
export function hint(value: unknown): string | undefined {
  return typeof value === "number" || typeof value === "string" ? String(value) : undefined;
}

// The label of the inherited option, for the empty option of a select.
export function inheritedLabel(
  options: readonly { value: string; label: string }[],
  inherited: unknown
): string | undefined {
  return inherited === undefined ? undefined : options.find((option) => option.value === inherited)?.label;
}

// Small inputs that the composite controls (shadows, gradient, transform,
// filter) share. Each part reports undefined when it is emptied.

const partClasses =
  "w-full min-w-0 rounded border border-gray-300 bg-white px-1 py-1 text-xs text-gray-900 outline-none focus:border-primary disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100";

export function PartLabel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[9px] uppercase tracking-wide text-gray-400">{label}</span>
      {children}
    </label>
  );
}

export function NumberPart({
  label,
  value,
  min,
  max,
  step,
  disabled,
  inherited,
  onChange,
}: {
  label: string;
  value: number | undefined;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  inherited?: unknown;
  onChange: (value: number | undefined) => void;
}) {
  return (
    <PartLabel label={label}>
      <input
        type="number"
        value={value === undefined ? "" : String(value)}
        min={min}
        max={max}
        step={step}
        placeholder={hint(inherited) ?? "–"}
        disabled={disabled}
        onChange={(event) =>
          onChange(event.target.value === "" ? undefined : Number(event.target.value))
        }
        className={partClasses}
      />
    </PartLabel>
  );
}

// A size with a unit. A unit picked before a size is kept until a size is typed.
export function LengthPart({
  label,
  value,
  min,
  max,
  disabled,
  inherited,
  onChange,
}: {
  label: string;
  value: { size: number; unit: LengthUnit } | undefined;
  min?: number;
  max?: number;
  disabled?: boolean;
  inherited?: { size: number; unit: LengthUnit };
  onChange: (value: { size: number; unit: LengthUnit } | undefined) => void;
}) {
  const [pendingUnit, setPendingUnit] = useState<LengthUnit>();
  const unit = value?.unit ?? pendingUnit ?? inherited?.unit ?? "px";

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[9px] uppercase tracking-wide text-gray-400">{label}</span>
      <span className="flex items-center gap-0.5">
        <input
          type="number"
          aria-label={label}
          value={value ? String(value.size) : ""}
          min={min}
          max={max}
          placeholder={hint(inherited?.size) ?? "–"}
          disabled={disabled}
          onChange={(event) =>
            onChange(event.target.value === "" ? undefined : { size: Number(event.target.value), unit })
          }
          className={partClasses}
        />
        <select
          aria-label={`${label} unit`}
          value={unit}
          disabled={disabled}
          onChange={(event) => {
            const chosenUnit = event.target.value as LengthUnit;
            setPendingUnit(chosenUnit);
            if (value) onChange({ size: value.size, unit: chosenUnit });
          }}
          className="shrink-0 rounded border border-gray-300 bg-white px-0.5 py-1 text-[10px] text-gray-600 outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400"
        >
          {LENGTH_UNITS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}

export function ColorPart({
  label,
  value,
  disabled,
  inherited,
  onChange,
}: {
  label: string;
  value: string | undefined;
  disabled?: boolean;
  inherited?: string;
  onChange: (value: string | undefined) => void;
}) {
  // Not a <label>: it would name the picker too. Each input has its own name.
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[9px] uppercase tracking-wide text-gray-400">{label}</span>
      <span className="flex items-center gap-1">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={[value, inherited].find((color) => color?.startsWith("#") && color.length === 7) ?? "#000000"}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="size-6 shrink-0 cursor-pointer rounded border border-gray-300 bg-transparent dark:border-gray-700"
        />
        <input
          type="text"
          aria-label={label}
          value={value ?? ""}
          placeholder={inherited ?? "—"}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value === "" ? undefined : event.target.value)}
          className={partClasses}
        />
      </span>
    </div>
  );
}

export function ChoicePart({
  label,
  value,
  options,
  disabled,
  inherited,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: readonly { value: string; label: string }[];
  disabled?: boolean;
  inherited?: string;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <PartLabel label={label}>
      <select
        value={value ?? ""}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value === "" ? undefined : event.target.value)}
        className={partClasses}
      >
        <option value="">{inheritedLabel(options, inherited) ?? "—"}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </PartLabel>
  );
}
