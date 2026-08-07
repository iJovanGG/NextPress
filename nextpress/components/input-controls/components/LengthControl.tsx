"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { useState } from "react";
import {
  controlHook,
  inputClasses,
  LENGTH_UNITS,
  type LengthControlConfig,
  type LengthUnit,
} from "../types";

export default function LengthControl({
  name,
  id,
  value,
  default: fallback,
  placeholder,
  inherited,
  disabled,
  styleType,
  min,
  max,
  step,
  units: declaredUnits,
  allowAuto,
  onChange,
}: LengthControlConfig) {
  const current = value ?? fallback;
  const units: readonly LengthUnit[] = declaredUnits ?? LENGTH_UNITS;
  const auto = current === "auto";
  const measure = typeof current === "object" ? current : undefined;
  const inheritedMeasure = typeof inherited === "object" ? inherited : undefined;
  // A unit picked before a size is typed: nothing is stored until there is a size.
  const [pendingUnit, setPendingUnit] = useState<LengthUnit>();
  const unit = measure?.unit ?? pendingUnit ?? inheritedMeasure?.unit ?? units[0];
  const hint = inherited === "auto" ? "auto" : inheritedMeasure ? String(inheritedMeasure.size) : undefined;

  const setUnit = (chosenUnit: string) => {
    if (chosenUnit === "auto") {
      onChange("auto");
      return;
    }
    setPendingUnit(chosenUnit as LengthUnit);
    onChange(measure ? { size: measure.size, unit: chosenUnit as LengthUnit } : undefined);
  };

  return (
    <div className={`${controlHook(styleType, "length")} flex items-center gap-1`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "length" }, value)} />
      <input
        type="number"
        id={id}
        aria-label="Size"
        value={measure ? String(measure.size) : ""}
        min={min}
        max={max}
        step={step}
        placeholder={auto ? "auto" : (hint ?? placeholder ?? "—")}
        disabled={disabled || auto}
        onChange={(event) =>
          onChange(
            event.target.value === ""
              ? emptiedValue({ type: "length" }, fallback)
              : { size: Number(event.target.value), unit }
          )
        }
        className={inputClasses(styleType)}
      />
      <select
        aria-label="Unit"
        value={auto ? "auto" : unit}
        disabled={disabled}
        onChange={(event) => setUnit(event.target.value)}
        className="shrink-0 rounded border border-gray-300 bg-white px-1 py-1 text-[10px] text-gray-600 outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400"
      >
        {units.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
        {allowAuto && <option value="auto">auto</option>}
      </select>
    </div>
  );
}
