"use client";

import { emptiedValue } from "../emptyOf";
import { controlHook, inputClasses, type NumberControlConfig } from "../types";
import { hint } from "./ControlParts";

export default function NumberControl({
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
  onChange,
}: NumberControlConfig) {
  const current = value ?? fallback;

  return (
    <input
      type="number"
      id={id}
      name={name}
      value={current === undefined ? "" : String(current)}
      placeholder={hint(inherited) ?? placeholder}
      disabled={disabled}
      min={min}
      max={max}
      step={step}
      onChange={(event) =>
        onChange(
          event.target.value === "" ? emptiedValue({ type: "number" }, fallback) : Number(event.target.value)
        )
      }
      className={`${controlHook(styleType, "number")} ${inputClasses(styleType)}`}
    />
  );
}
