"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { ChoicePart, ColorPart, NumberPart } from "./ControlParts";
import {
  controlHook,
  withoutEmptyParts,
  type GradientControlConfig,
  type GradientValue,
} from "../types";

const TYPES = [
  { value: "linear", label: "Linear" },
  { value: "radial", label: "Radial" },
] as const;

export default function GradientControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  inherited = {},
  onChange,
}: GradientControlConfig) {
  const current: GradientValue = value ?? fallback ?? {};
  const set = (patch: Partial<GradientValue>) =>
    onChange(withoutEmptyParts({ ...current, ...patch }, emptiedValue({ type: "gradient" }, fallback)));

  return (
    <div id={id} className={`${controlHook(styleType, "gradient")} grid grid-cols-2 gap-1`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "gradient" }, value)} />
      <ChoicePart
        label="Type"
        value={current.type} inherited={inherited.type}
        options={TYPES}
        disabled={disabled}
        onChange={(type) => set({ type: type as GradientValue["type"] })}
      />
      <NumberPart
        label="Angle"
        value={current.angle} inherited={inherited.angle}
        min={0}
        max={360}
        disabled={disabled || (current.type ?? inherited.type) === "radial"}
        onChange={(angle) => set({ angle })}
      />
      <ColorPart label="Color 1" value={current.from} inherited={inherited.from} disabled={disabled} onChange={(from) => set({ from })} />
      <NumberPart
        label="Stop 1 %"
        value={current.fromStop} inherited={inherited.fromStop}
        min={0}
        max={100}
        disabled={disabled}
        onChange={(fromStop) => set({ fromStop })}
      />
      <ColorPart label="Color 2" value={current.to} inherited={inherited.to} disabled={disabled} onChange={(to) => set({ to })} />
      <NumberPart
        label="Stop 2 %"
        value={current.toStop} inherited={inherited.toStop}
        min={0}
        max={100}
        disabled={disabled}
        onChange={(toStop) => set({ toStop })}
      />
    </div>
  );
}
