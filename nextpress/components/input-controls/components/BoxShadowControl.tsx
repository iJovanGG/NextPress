"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { ColorPart, NumberPart } from "./ControlParts";
import {
  controlHook,
  withoutEmptyParts,
  type BoxShadowControlConfig,
  type BoxShadowValue,
} from "../types";

export default function BoxShadowControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  inherited = {},
  onChange,
}: BoxShadowControlConfig) {
  const current: BoxShadowValue = value ?? fallback ?? {};
  const set = (patch: Partial<BoxShadowValue>) =>
    onChange(withoutEmptyParts({ ...current, ...patch }, emptiedValue({ type: "boxshadow" }, fallback)));

  return (
    <div id={id} className={`${controlHook(styleType, "boxshadow")} grid grid-cols-4 gap-1`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "boxshadow" }, value)} />
      <NumberPart label="X" value={current.x} inherited={inherited.x} min={-100} max={100} disabled={disabled} onChange={(x) => set({ x })} />
      <NumberPart label="Y" value={current.y} inherited={inherited.y} min={-100} max={100} disabled={disabled} onChange={(y) => set({ y })} />
      <NumberPart label="Blur" value={current.blur} inherited={inherited.blur} min={0} max={100} disabled={disabled} onChange={(blur) => set({ blur })} />
      <NumberPart
        label="Spread"
        value={current.spread} inherited={inherited.spread}
        min={-100}
        max={100}
        disabled={disabled}
        onChange={(spread) => set({ spread })}
      />
      <div className="col-span-3">
        <ColorPart label="Color" value={current.color} inherited={inherited.color} disabled={disabled} onChange={(color) => set({ color })} />
      </div>
      <label className="flex items-end gap-1 pb-1.5 text-[10px] text-gray-500 dark:text-gray-400">
        <input
          type="checkbox"
          checked={current.inset ?? false}
          disabled={disabled}
          // Unchecked is stored as nothing, so a cleared control stays empty.
          onChange={(event) => set({ inset: event.target.checked || undefined })}
        />
        Inset
      </label>
    </div>
  );
}
