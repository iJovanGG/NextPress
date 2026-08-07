"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import {
  controlHook,
  LENGTH_UNITS,
  type DimensionsControlConfig,
  type DimensionsValue,
  type DimensionUnit,
} from "../types";
import { hint } from "./ControlParts";

const SIDES = ["top", "right", "bottom", "left"] as const;
const SIDE_LABELS: [string, string, string, string] = ["top", "right", "bottom", "left"];

export default function DimensionsControl({
  name,
  id,
  value,
  default: fallback,
  placeholder,
  inherited = {},
  disabled,
  styleType,
  min,
  max,
  units: declaredUnits,
  labels = SIDE_LABELS,
  onChange,
}: DimensionsControlConfig) {
  const current: DimensionsValue = value ?? fallback ?? {};
  const units: readonly DimensionUnit[] = declaredUnits ?? LENGTH_UNITS;
  const unit = current.unit ?? inherited.unit ?? units[0];
  const linked = current.linked ?? inherited.linked ?? true;

  const update = (updated: DimensionsValue) => {
    const hasSide = SIDES.some((side) => updated[side] !== undefined);
    // A unit or link the author changed stays when the sides are emptied.
    const unitChanged = updated.unit !== (fallback?.unit ?? inherited.unit ?? units[0]);
    const linkChanged = updated.linked !== (fallback?.linked ?? inherited.linked ?? true);
    // Nothing set means nothing stored -- keeps saved documents free of empty
    // dimension objects.
    onChange(hasSide || unitChanged || linkChanged ? updated : emptiedValue({ type: "dimensions" }, fallback));
  };

  const setSide = (side: (typeof SIDES)[number], raw: string) => {
    const parsed = raw === "" ? undefined : Number(raw);
    const updated: DimensionsValue = { ...current, unit, linked };

    if (linked) for (const each of SIDES) updated[each] = parsed;
    else updated[side] = parsed;

    update(updated);
  };

  return (
    <div className={`${controlHook(styleType, "dimensions")} flex flex-col gap-1`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "dimensions" }, value)} />
      <div className="flex items-start gap-1">
        {SIDES.map((side, index) => (
          <span key={side} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
            <input
              id={side === "top" ? id : undefined}
              type="number"
              aria-label={labels[index]}
              value={current[side] === undefined ? "" : String(current[side])}
              min={min}
              max={max}
              placeholder={hint(inherited[side]) ?? placeholder ?? "–"}
              disabled={disabled}
              onChange={(event) => setSide(side, event.target.value)}
              className="w-full min-w-0 rounded border border-gray-300 bg-white px-1 py-1 text-center text-xs text-gray-900 outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
            />
            <span aria-hidden="true" className="text-[9px] leading-tight text-center uppercase tracking-wide text-gray-400">
              {labels[index]}
            </span>
          </span>
        ))}

        <button
          type="button"
          role="switch"
          aria-checked={linked}
          aria-label="Link values"
          disabled={disabled}
          title={linked ? "Values linked" : "Values independent"}
          onClick={() => onChange({ ...current, unit, linked: !linked })}
          className={`flex size-6 shrink-0 items-center justify-center rounded border ${
            linked
              ? "border-primary text-primary"
              : "border-gray-300 text-gray-400 dark:border-gray-700"
          }`}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3 fill-current">
            <path d="M6.5 9.5a3 3 0 0 1 0-4.24l1.77-1.77a3 3 0 0 1 4.24 4.24l-.88.89-1.06-1.06.88-.89a1.5 1.5 0 0 0-2.12-2.12L7.56 6.32A1.5 1.5 0 0 0 7.56 8.44zM9.5 6.5a3 3 0 0 1 0 4.24l-1.77 1.77a3 3 0 0 1-4.24-4.24l.88-.89 1.06 1.06-.88.89a1.5 1.5 0 0 0 2.12 2.12l1.77-1.77A1.5 1.5 0 0 0 8.44 7.56z" />
          </svg>
        </button>
      </div>

      <div className="flex justify-end">
        <select
          aria-label="Unit"
          value={unit}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...current, linked, unit: event.target.value as DimensionUnit })
          }
          className="rounded border border-gray-300 bg-white px-1 text-[10px] text-gray-600 outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400"
        >
          {units.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
