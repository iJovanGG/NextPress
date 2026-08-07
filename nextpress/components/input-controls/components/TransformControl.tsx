"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { ChoicePart, LengthPart, NumberPart } from "./ControlParts";
import {
  controlHook,
  TRANSFORM_ORIGINS,
  withoutEmptyParts,
  type TransformControlConfig,
  type TransformValue,
} from "../types";

const ORIGINS = TRANSFORM_ORIGINS.map((value) => ({
  value,
  label: value.charAt(0).toUpperCase() + value.slice(1),
}));

export default function TransformControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  inherited = {},
  onChange,
}: TransformControlConfig) {
  const current: TransformValue = value ?? fallback ?? {};
  const set = (patch: Partial<TransformValue>) =>
    onChange(withoutEmptyParts({ ...current, ...patch }, emptiedValue({ type: "transform" }, fallback)));

  return (
    <div id={id} className={`${controlHook(styleType, "transform")} grid grid-cols-2 gap-1`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "transform" }, value)} />
      <LengthPart label="Move X" value={current.moveX} inherited={inherited.moveX} min={-2000} max={2000} disabled={disabled} onChange={(moveX) => set({ moveX })} />
      <LengthPart label="Move Y" value={current.moveY} inherited={inherited.moveY} min={-2000} max={2000} disabled={disabled} onChange={(moveY) => set({ moveY })} />
      <NumberPart label="Rotate °" value={current.rotate} inherited={inherited.rotate} min={-360} max={360} disabled={disabled} onChange={(rotate) => set({ rotate })} />
      <NumberPart label="Scale" value={current.scale} inherited={inherited.scale} min={0} max={10} step={0.05} disabled={disabled} onChange={(scale) => set({ scale })} />
      <NumberPart label="Skew X °" value={current.skewX} inherited={inherited.skewX} min={-89} max={89} disabled={disabled} onChange={(skewX) => set({ skewX })} />
      <NumberPart label="Skew Y °" value={current.skewY} inherited={inherited.skewY} min={-89} max={89} disabled={disabled} onChange={(skewY) => set({ skewY })} />
      <div className="col-span-2">
        <ChoicePart
          label="Origin"
          value={current.origin} inherited={inherited.origin}
          options={ORIGINS}
          disabled={disabled}
          onChange={(origin) => set({ origin: origin as TransformValue["origin"] })}
        />
      </div>
    </div>
  );
}
