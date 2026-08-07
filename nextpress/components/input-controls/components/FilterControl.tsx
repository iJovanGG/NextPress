"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { NumberPart } from "./ControlParts";
import {
  controlHook,
  withoutEmptyParts,
  type FilterControlConfig,
  type FilterValue,
} from "../types";

export default function FilterControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  inherited = {},
  onChange,
}: FilterControlConfig) {
  const current: FilterValue = value ?? fallback ?? {};
  const set = (patch: Partial<FilterValue>) =>
    onChange(withoutEmptyParts({ ...current, ...patch }, emptiedValue({ type: "filter" }, fallback)));

  return (
    <div id={id} className={`${controlHook(styleType, "filter")} grid grid-cols-3 gap-1`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "filter" }, value)} />
      <NumberPart label="Blur px" value={current.blur} inherited={inherited.blur} min={0} max={100} disabled={disabled} onChange={(blur) => set({ blur })} />
      <NumberPart
        label="Brightness"
        value={current.brightness} inherited={inherited.brightness}
        min={0}
        max={400}
        disabled={disabled}
        onChange={(brightness) => set({ brightness })}
      />
      <NumberPart
        label="Contrast"
        value={current.contrast} inherited={inherited.contrast}
        min={0}
        max={400}
        disabled={disabled}
        onChange={(contrast) => set({ contrast })}
      />
      <NumberPart
        label="Saturation"
        value={current.saturation} inherited={inherited.saturation}
        min={0}
        max={400}
        disabled={disabled}
        onChange={(saturation) => set({ saturation })}
      />
      <NumberPart label="Hue °" value={current.hue} inherited={inherited.hue} min={-360} max={360} disabled={disabled} onChange={(hue) => set({ hue })} />
    </div>
  );
}
