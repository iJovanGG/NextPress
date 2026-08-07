"use client";

import { controlHook, inputClasses, type TextControlConfig } from "../types";
import { emptiedValue } from "../emptyOf";

export default function TextControl({
  name,
  id,
  value,
  default: fallback,
  placeholder,
  disabled,
  styleType,
  inputType,
  autoComplete,
  maxLength,
  onChange,
}: TextControlConfig) {
  const current = value ?? fallback;

  return (
    <input
      type={inputType ?? "text"}
      id={id}
      name={name}
      value={current ?? ""}
      placeholder={placeholder}
      autoComplete={autoComplete}
      disabled={disabled}
      maxLength={maxLength}
      onChange={(event) =>
        onChange(event.target.value === "" ? emptiedValue({ type: "text" }, fallback) : event.target.value)
      }
      className={`${controlHook(styleType, "text")} ${inputClasses(styleType)}`}
    />
  );
}
