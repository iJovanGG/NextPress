"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { ChoicePart, NumberPart } from "./ControlParts";
import {
  controlHook,
  TRANSITION_PROPERTIES,
  TRANSITION_TIMINGS,
  withoutEmptyParts,
  type TransitionControlConfig,
  type TransitionValue,
} from "../types";

const asOptions = (values: readonly string[]) => values.map((value) => ({ value, label: value }));

export default function TransitionControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  inherited = {},
  onChange,
}: TransitionControlConfig) {
  const current: TransitionValue = value ?? fallback ?? {};
  const set = (patch: Partial<TransitionValue>) =>
    onChange(withoutEmptyParts({ ...current, ...patch }, emptiedValue({ type: "transition" }, fallback)));

  return (
    <div id={id} className={`${controlHook(styleType, "transition")} grid grid-cols-2 gap-1`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "transition" }, value)} />
      <ChoicePart
        label="Property"
        value={current.property}
        inherited={inherited.property}
        options={asOptions(TRANSITION_PROPERTIES)}
        disabled={disabled}
        onChange={(property) => set({ property: property as TransitionValue["property"] })}
      />
      <ChoicePart
        label="Timing"
        value={current.timing}
        inherited={inherited.timing}
        options={asOptions(TRANSITION_TIMINGS)}
        disabled={disabled}
        onChange={(timing) => set({ timing: timing as TransitionValue["timing"] })}
      />
      <NumberPart
        label="Duration ms"
        value={current.duration}
        inherited={inherited.duration}
        min={0}
        max={10000}
        step={50}
        disabled={disabled}
        onChange={(duration) => set({ duration })}
      />
      <NumberPart
        label="Delay ms"
        value={current.delay}
        inherited={inherited.delay}
        min={0}
        max={10000}
        step={50}
        disabled={disabled}
        onChange={(delay) => set({ delay })}
      />
    </div>
  );
}
