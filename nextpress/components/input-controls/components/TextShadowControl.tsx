"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { ColorPart, NumberPart } from "./ControlParts";
import {
  controlHook,
  withoutEmptyParts,
  type TextShadowControlConfig,
  type TextShadowValue,
} from "../types";

export default function TextShadowControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  inherited = {},
  onChange,
}: TextShadowControlConfig) {
  const current: TextShadowValue = value ?? fallback ?? {};
  const set = (patch: Partial<TextShadowValue>) =>
    onChange(withoutEmptyParts({ ...current, ...patch }, emptiedValue({ type: "textshadow" }, fallback)));

  return (
    <div id={id} className={`${controlHook(styleType, "textshadow")} grid grid-cols-3 gap-1`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "textshadow" }, value)} />
      <NumberPart label="X" value={current.x} inherited={inherited.x} min={-100} max={100} disabled={disabled} onChange={(x) => set({ x })} />
      <NumberPart label="Y" value={current.y} inherited={inherited.y} min={-100} max={100} disabled={disabled} onChange={(y) => set({ y })} />
      <NumberPart label="Blur" value={current.blur} inherited={inherited.blur} min={0} max={100} disabled={disabled} onChange={(blur) => set({ blur })} />
      <div className="col-span-3">
        <ColorPart label="Color" value={current.color} inherited={inherited.color} disabled={disabled} onChange={(color) => set({ color })} />
      </div>
    </div>
  );
}
