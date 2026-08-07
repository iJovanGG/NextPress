"use client";

import { controlHook, inputClasses, type TextareaControlConfig } from "../types";
import { emptiedValue } from "../emptyOf";

export default function TextareaControl({
  name,
  id,
  value,
  default: fallback,
  placeholder,
  disabled,
  styleType,
  rows,
  maxLength,
  onChange,
}: TextareaControlConfig) {
  const current = value ?? fallback;

  return (
    <textarea
      id={id}
      name={name}
      value={current ?? ""}
      placeholder={placeholder}
      disabled={disabled}
      rows={rows ?? 3}
      maxLength={maxLength}
      onChange={(event) =>
        onChange(event.target.value === "" ? emptiedValue({ type: "textarea" }, fallback) : event.target.value)
      }
      className={`${controlHook(styleType, "textarea")} ${inputClasses(styleType)} resize-y`}
    />
  );
}
