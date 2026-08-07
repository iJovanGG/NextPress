"use client";

import { useRef } from "react";
import { controlHook, inputClasses, type BaseControlConfig } from "../types";

// Shows the value in the site format and opens the browser's own picker. The
// hidden native input holds the value, so a form still submits "2026-11-26" or "14:30".
export default function PickerInput({
  kind,
  shown,
  placeholder,
  name,
  id,
  value,
  disabled,
  styleType,
  min,
  max,
  cleared,
  onChange,
}: {
  kind: "date" | "time" | "datetime-local";
  // The value in the site format, or empty text when there is none.
  shown: string;
  placeholder: string;
  value: string;
  min?: string;
  max?: string;
  // What a cleared value stores: "" when the control has a default, so the default does not come back.
  cleared?: string;
  onChange: (value: string | undefined) => void;
} & Pick<BaseControlConfig<string>, "name" | "id" | "disabled" | "styleType">) {
  const native = useRef<HTMLInputElement>(null);
  const open = () => native.current?.showPicker?.();
  const canClear = value !== "" && !disabled;

  return (
    <div className="relative">
      <input
        type="text"
        readOnly
        id={id}
        value={shown}
        placeholder={placeholder}
        disabled={disabled}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          open();
        }}
        className={`${controlHook(styleType, kind === "datetime-local" ? "datetime" : kind)} ${inputClasses(styleType)} cursor-pointer ${canClear ? "pr-8" : ""}`}
      />
      {canClear && (
        <button
          type="button"
          aria-label="Clear"
          onClick={() => onChange(cleared)}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-100"
        >
          &times;
        </button>
      )}
      <input
        ref={native}
        type={kind}
        name={name}
        value={value}
        disabled={disabled}
        min={min}
        max={max}
        tabIndex={-1}
        aria-hidden
        onChange={(event) => onChange(event.target.value === "" ? cleared : event.target.value)}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />
    </div>
  );
}
