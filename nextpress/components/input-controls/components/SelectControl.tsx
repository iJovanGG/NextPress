"use client";

import { emptiedValue } from "../emptyOf";
import { controlHook, inputClasses, type SelectControlConfig } from "../types";
import { inheritedLabel } from "./ControlParts";

function toList(value: string | string[] | undefined): string[] {
  if (value === undefined || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

export default function SelectControl({
  name,
  id,
  value,
  default: fallback,
  placeholder,
  inherited,
  disabled,
  styleType,
  options,
  multiple,
  onChange,
}: SelectControlConfig) {
  const emptied = emptiedValue<string | string[]>({ type: "select", multiple }, fallback);
  const chosen = toList(value ?? fallback);
  // A stored value whose option has gone (deleted post, changed parent) is
  // shown rather than silently blanked. Not while disabled: a host disables
  // the control while its options load.
  const orphans = disabled
    ? []
    : chosen.filter(
        (entry) => !options.some((option) => option.value === entry)
      );

  return (
    <select
      id={id}
      name={name}
      multiple={multiple}
      value={multiple ? chosen : (chosen[0] ?? "")}
      disabled={disabled}
      onChange={(event) => {
        if (multiple) {
          const selected = Array.from(
            event.target.selectedOptions,
            (option) => option.value
          );
          onChange(selected.length === 0 ? emptied : selected);
          return;
        }
        onChange(event.target.value === "" ? emptied : event.target.value);
      }}
      className={`${controlHook(styleType, "select")} ${inputClasses(styleType)}`}
    >
      {!multiple && (
        <option value="">
          {inheritedLabel(options, inherited) ?? placeholder ?? "—"}
        </option>
      )}
      {orphans.map((orphan) => (
        <option key={orphan} value={orphan} disabled>
          {orphan} (unavailable)
        </option>
      ))}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
