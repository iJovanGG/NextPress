"use client";

import { emptiedValue } from "../emptyOf";
import { useRef, useState } from "react";
import { colorAlpha, parseColor, withAlpha } from "../colorSwatch";
import { controlHook, inputClasses, type ColorControlConfig } from "../types";
import { resolveColor, useSiteColors } from "../siteColors";
import { CSS_VARIABLE_NAME, colorVariableName } from "../typography";
import ColorPickerPopup from "./ColorPickerPopup";

const CHECKERBOARD = "repeating-conic-gradient(#d1d5db 0% 25%, #ffffff 0% 50%) 0 0 / 8px 8px";

// A swatch that opens the color picker, and the stored color as text. The hex and opacity inputs
// are in the popup.
export default function ColorControl({
  name,
  id,
  value,
  default: fallback,
  placeholder,
  inherited,
  disabled,
  styleType,
  alpha = false,
  onChange,
}: ColorControlConfig) {
  const current = value ?? fallback;
  const shown = current ?? inherited;
  const [open, setOpen] = useState(false);
  const swatch = useRef<HTMLButtonElement>(null);

  // Only a color that the control can read paints the swatch, so text that is not a color does not
  // reach a style attribute.
  // A var() paints with its value from the site color list. Not in the list, it paints nothing.
  const siteColors = useSiteColors();
  const resolved = resolveColor(shown, siteColors);
  const parsed = parseColor(resolved);
  const paint = parsed ? withAlpha(parsed.hex, colorAlpha(resolved)) : undefined;

  // A variable is typed as its name. A typed var() is refused, so the field shows one form only.
  const typeText = (text: string) => {
    if (text.startsWith("var(")) return;
    if (CSS_VARIABLE_NAME.test(text)) return onChange(`var(${text})`);
    onChange(text === "" ? emptiedValue({ type: "color" }, fallback) : text);
  };

  return (
    <div className={`${controlHook(styleType, "color")} flex items-center gap-2`}>
      <button
        ref={swatch}
        type="button"
        aria-label="Pick a color"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((on) => !on)}
        style={{ background: paint ? `linear-gradient(${paint}, ${paint}), ${CHECKERBOARD}` : CHECKERBOARD }}
        className="size-7 shrink-0 cursor-pointer rounded border border-gray-300 dark:border-gray-700"
      />
      {/* A form posts the stored value, not the variable name that the text field shows. */}
      <input type="hidden" name={name} value={current ?? ""} />
      <input
        type="text"
        id={id}
        value={colorVariableName(current) ?? current ?? ""}
        placeholder={inherited ?? placeholder ?? "—"}
        disabled={disabled}
        onChange={(event) => typeText(event.target.value)}
        className={inputClasses(styleType)}
      />
      {open && (
        <ColorPickerPopup
          // eslint-disable-next-line react-hooks/refs -- the popup mounts only after the swatch exists.
          anchor={swatch.current}
          value={resolved}
          siteColorName={colorVariableName(shown)}
          alpha={alpha}
          onChange={onChange}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
