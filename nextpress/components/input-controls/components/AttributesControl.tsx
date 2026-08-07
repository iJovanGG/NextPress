"use client";

import { emptiedValue } from "../emptyOf";
import { controlHook, inputClasses, type AttributesControlConfig } from "../types";

// HTML attributes as text, one `name|value` per line. Its validator names each
// line that the renderers leave out.
export default function AttributesControl({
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
}: AttributesControlConfig) {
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
      spellCheck={false}
      onChange={(event) => onChange(event.target.value === "" ? emptiedValue({ type: "attributes" }, fallback) : event.target.value)}
      className={`${controlHook(styleType, "attributes")} ${inputClasses(styleType)} resize-y font-mono`}
    />
  );
}
