"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FONT_FAMILIES,
  FONT_STYLES,
  FONT_WEIGHTS,
  MAX_LINE_CLAMP,
  TEXT_ALIGNS,
  TEXT_DECORATIONS,
  TEXT_TRANSFORMS,
  TEXT_WRAPS,
  WHITE_SPACES,
  WORD_BREAKS,
  familyKeyFor,
  stackFor,
} from "NextPress/components/input-controls/typography";
import {
  controlHook,
  type ControlStyleType,
  type TypographyControlConfig,
  type TypographySetting,
  type TypographyUnit,
  type TypographyValue,
} from "../types";
import { usePopupPlacement } from "../popupPlacement";
import { hint, inheritedLabel } from "./ControlParts";
import ColorControl from "./ColorControl";
import { COLOR_PICKER_LABEL } from "./ColorPickerPopup";

const UNITS: TypographyUnit[] = ["px", "em", "rem", "%"];

const WINDOW_WIDTH = 360;

// The settings window of the control. It sits in the body, so a panel that scrolls does not cut it.
function TypographyWindow({
  anchor,
  onClose,
  children,
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const size = useContext(SizeContext);
  const style = usePopupPlacement(anchor, popup, WINDOW_WIDTH);

  useEffect(() => {
    // The color picker popup sits in the body, outside this window, but it belongs to it.
    const inColorPicker = (target: Node) => (target as Element).closest?.(`[aria-label="${COLOR_PICKER_LABEL}"]`) != null;
    const away = (event: Event) => {
      const target = event.target as Node;
      if (inColorPicker(target)) return;
      if (!popup.current?.contains(target) && !anchor?.contains(target)) onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    // The window scrolls itself when it is taller than the room, and that is no reason to close.
    const scrolled = (event: Event) => {
      const target = event.target as Node;
      if (!popup.current?.contains(target) && !inColorPicker(target)) onClose();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", scrolled, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", scrolled, true);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={popup}
      role="dialog"
      aria-label="Typography"
      style={style}
      className={`fixed z-[60] flex flex-col ${size.window} rounded-xl border border-gray-200 bg-white shadow-theme-lg dark:border-gray-800 dark:bg-gray-900`}
    >
      {children}
    </div>,
    document.body
  );
}

const FIELD =
  "w-full rounded border border-gray-300 bg-white text-gray-900 outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100";
const UNIT =
  "shrink-0 rounded border border-gray-300 bg-white text-gray-600 outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400";

// "compact" is the element settings panel. "regular" is the larger size.
const SIZES: Record<ControlStyleType, Record<"field" | "unit" | "label" | "color" | "header" | "badge" | "icon" | "window", string>> = {
  compact: {
    field: `${FIELD} px-1.5 py-1 text-xs`,
    unit: `${UNIT} w-16 px-1.5 py-1 text-xs`,
    label: "w-[5.5rem] text-[11px]",
    color: "h-7 w-11",
    header: "px-2.5 py-2 text-xs",
    badge: "px-1 text-[10px]",
    icon: "size-3.5",
    window: "gap-2 p-2.5",
  },
  regular: {
    field: `${FIELD} px-2 py-1.5 text-sm`,
    unit: `${UNIT} w-[4.5rem] px-2 py-1.5 text-sm`,
    label: "w-24 text-theme-xs",
    color: "h-8 w-12",
    header: "px-3 py-2.5 text-sm",
    badge: "px-1.5 text-theme-xs",
    icon: "size-4",
    window: "gap-2.5 p-3",
  },
};

const SizeContext = createContext(SIZES.regular);

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  const size = useContext(SizeContext);
  return (
    <label className="flex items-center gap-3">
      <span className={`${size.label} shrink-0 text-gray-500 dark:text-gray-400`}>
        {label}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-1">{children}</span>
    </label>
  );
}

// Shows its rows unless the setting is excluded.
function Setting({
  name,
  exclude,
  children,
}: {
  name: TypographySetting;
  exclude: TypographySetting[];
  children: React.ReactNode;
}) {
  return exclude.includes(name) ? null : <>{children}</>;
}

// The empty option of a select names the inherited option, when there is one.
function emptyLabel(
  entry: { value: string; label: string },
  options: readonly { value: string; label: string }[],
  inherited: string | undefined
) {
  return (entry.value === "" ? inheritedLabel(options, inherited) : undefined) ?? entry.label;
}

function ChoiceRow({
  label,
  ariaLabel,
  options,
  value,
  inherited,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  options: readonly { value: string; label: string }[];
  value: string | undefined;
  inherited?: string;
  onChange: (value: string) => void;
}) {
  const size = useContext(SizeContext);
  return (
    <Row label={label}>
      <select
        aria-label={ariaLabel}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
        className={size.field}
      >
        {options.map((entry) => (
          <option key={entry.value} value={entry.value}>
            {emptyLabel(entry, options, inherited)}
          </option>
        ))}
      </select>
    </Row>
  );
}

// A number with its own unit select.
function MeasureRow({
  label,
  ariaLabel,
  value,
  unit,
  step,
  inherited,
  inheritedUnit,
  onValue,
  onUnit,
}: {
  label: string;
  ariaLabel: string;
  value: number | undefined;
  unit: TypographyUnit | undefined;
  step?: string;
  inherited?: number;
  inheritedUnit?: TypographyUnit;
  onValue: (raw: string) => void;
  onUnit: (unit: TypographyUnit) => void;
}) {
  const size = useContext(SizeContext);
  return (
    <Row label={label}>
      <input
        type="number"
        step={step}
        aria-label={ariaLabel}
        placeholder={hint(inherited) ?? "–"}
        value={value ?? ""}
        onChange={(event) => onValue(event.target.value)}
        className={size.field}
      />
      <select
        aria-label={`${ariaLabel} unit`}
        value={unit ?? inheritedUnit ?? "px"}
        onChange={(event) => onUnit(event.target.value as TypographyUnit)}
        className={size.unit}
      >
        {UNITS.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </Row>
  );
}

function ColorRow({
  label,
  value,
  inherited,
  onChange,
}: {
  label: string;
  value: string | undefined;
  inherited?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Row label={label}>
      <ColorControl
        type="color"
        name=""
        alpha
        value={value}
        inherited={inherited}
        onChange={(color) => onChange(color ?? "")}
      />
    </Row>
  );
}

type NumberKey = "lineHeight" | "lineClamp";

type MeasureKey =
  | "fontSize"
  | "letterSpacing"
  | "wordSpacing"
  | "textDecorationThickness"
  | "textUnderlineOffset";

export default function TypographyControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType = "regular",
  inherited = {},
  exclude = [],
  onChange,
}: TypographyControlConfig) {
  const current: TypographyValue = value ?? fallback ?? {};
  const familyKey = familyKeyFor(current);
  const [showCustom, setShowCustom] = useState(familyKey === "custom");
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const size = SIZES[styleType];

  // Any group member returning to empty drops it from the stored object, so an
  // untouched typography setting is stored as nothing at all rather than as a
  // bag of undefined keys.
  const update = (patch: Partial<TypographyValue>) => {
    const updated: TypographyValue = { ...current, ...patch };

    for (const key of Object.keys(updated) as (keyof TypographyValue)[]) {
      const entry = updated[key];
      if (entry === undefined || entry === "") delete updated[key];
    }

    onChange(Object.keys(updated).length === 0 ? emptiedValue({ type: "typography" }, fallback) : updated);
  };

  const setFamily = (key: string) => {
    if (key === "custom") {
      setShowCustom(true);
      return;
    }
    setShowCustom(false);
    update({ fontFamily: stackFor(key) });
  };

  const setNumber = (key: NumberKey, raw: string) =>
    update({ [key]: raw === "" ? undefined : Number(raw) });

  // The unit the row shows is stored with the number, so an inherited unit is
  // not lost: a number without a unit is written in px.
  const setMeasure = (key: MeasureKey, raw: string) => {
    if (raw === "") return update({ [key]: undefined });
    const unitKey = `${key}Unit` as const;
    update({ [key]: Number(raw), [unitKey]: current[unitKey] ?? inherited[unitKey] ?? "px" });
  };

  const activeCount = Object.keys(current).filter(
    (key) => !key.endsWith("Unit")
  ).length;

  return (
    <div
      className={`${controlHook(styleType, "typography")} rounded border border-gray-300 dark:border-gray-700`}
    >
      <input type="hidden" name={name} value={jsonFieldValue({ type: "typography" }, value)} />
      <button
        ref={setAnchor}
        type="button"
        id={id}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        className={`flex w-full items-center justify-between ${size.header} text-gray-600 dark:text-gray-300`}
      >
        <span className="flex items-center gap-1.5">
          <span className="font-medium">Typography</span>
          {activeCount > 0 && (
            <span className={`rounded bg-primary ${size.badge} text-white`}>
              {activeCount}
            </span>
          )}
        </span>

        <span className="flex items-center gap-1">
          {activeCount > 0 && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Reset typography"
              title="Reset"
              onClick={(event) => {
                event.stopPropagation();
                onChange(undefined);
                setShowCustom(false);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.stopPropagation();
                onChange(undefined);
                setShowCustom(false);
              }}
              className="text-gray-400 hover:text-gray-900 dark:hover:text-gray-100"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" className={`${size.icon} fill-current`}>
                <path d="M8 3a5 5 0 1 0 4.9 4h-1.55A3.5 3.5 0 1 1 8 4.5V7l3-2.5L8 2z" />
              </svg>
            </span>
          )}
          <svg
            viewBox="0 0 16 16"
            aria-hidden="true"
            className={`${size.icon} fill-current transition-transform ${open ? "rotate-180" : ""}`}
          >
            <path d="M4 6l4 4 4-4z" />
          </svg>
        </span>
      </button>

      {open && (
        <SizeContext.Provider value={size}>
        <TypographyWindow anchor={anchor} onClose={() => setOpen(false)}>
          <Setting name="fontFamily" exclude={exclude}>
            <Row label="Family">
              <select
                aria-label="Font family"
                value={showCustom ? "custom" : familyKey}
                onChange={(event) => setFamily(event.target.value)}
                className={size.field}
              >
                {FONT_FAMILIES.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {emptyLabel(entry, FONT_FAMILIES, familyKeyFor(inherited))}
                  </option>
                ))}
              </select>
            </Row>
          </Setting>

          <Setting name="fontFamily" exclude={exclude}>
            {showCustom && (
              <Row label="">
                <input
                  type="text"
                  aria-label="Custom font family"
                  placeholder="'Inter', sans-serif"
                  defaultValue={familyKey === "custom" ? current.fontFamily : ""}
                  onChange={(event) => update({ fontFamily: event.target.value })}
                  className={size.field}
                />
              </Row>
            )}
          </Setting>

          <Setting name="fontSize" exclude={exclude}>
            <MeasureRow
              label="Size"
              ariaLabel="Font size"
              value={current.fontSize}
              unit={current.fontSizeUnit}
              inherited={inherited.fontSize}
              inheritedUnit={inherited.fontSizeUnit}
              onValue={(raw) => setMeasure("fontSize", raw)}
              onUnit={(fontSizeUnit) => update({ fontSizeUnit })}
            />
          </Setting>

          <Setting name="fontWeight" exclude={exclude}>
            <ChoiceRow
              label="Weight"
              ariaLabel="Font weight"
              options={FONT_WEIGHTS}
              value={current.fontWeight}
              inherited={inherited.fontWeight}
              onChange={(fontWeight) => update({ fontWeight })}
            />
          </Setting>

          <Setting name="fontStyle" exclude={exclude}>
            <ChoiceRow
              label="Style"
              ariaLabel="Font style"
              options={FONT_STYLES}
              value={current.fontStyle}
              inherited={inherited.fontStyle}
              onChange={(fontStyle) => update({ fontStyle })}
            />
          </Setting>

          <Setting name="textTransform" exclude={exclude}>
            <ChoiceRow
              label="Transform"
              ariaLabel="Text transform"
              options={TEXT_TRANSFORMS}
              value={current.textTransform}
              inherited={inherited.textTransform}
              onChange={(textTransform) => update({ textTransform })}
            />
          </Setting>

          <Setting name="textDecoration" exclude={exclude}>
            <ChoiceRow
              label="Decoration"
              ariaLabel="Text decoration"
              options={TEXT_DECORATIONS}
              value={current.textDecoration}
              inherited={inherited.textDecoration}
              onChange={(textDecoration) => update({ textDecoration })}
            />
          </Setting>

          <Setting name="lineHeight" exclude={exclude}>
            <Row label="Line height">
              <input
                type="number"
                step="0.1"
                aria-label="Line height"
                // Unitless on purpose: a ratio scales with the font size.
                placeholder={hint(inherited.lineHeight) ?? "1.5"}
                value={current.lineHeight ?? ""}
                onChange={(event) => setNumber("lineHeight", event.target.value)}
                className={size.field}
              />
            </Row>
          </Setting>

          <Setting name="letterSpacing" exclude={exclude}>
            <MeasureRow
              label="Spacing"
              ariaLabel="Letter spacing"
              step="0.1"
              value={current.letterSpacing}
              unit={current.letterSpacingUnit}
              inherited={inherited.letterSpacing}
              inheritedUnit={inherited.letterSpacingUnit}
              onValue={(raw) => setMeasure("letterSpacing", raw)}
              onUnit={(letterSpacingUnit) => update({ letterSpacingUnit })}
            />
          </Setting>

          <Setting name="color" exclude={exclude}>
            <ColorRow
              label="Color"
              value={current.color}
              inherited={inherited.color}
              onChange={(color) => update({ color })}
            />
          </Setting>

          <Setting name="textAlign" exclude={exclude}>
            <ChoiceRow
              label="Align"
              ariaLabel="Text align"
              options={TEXT_ALIGNS}
              value={current.textAlign}
              inherited={inherited.textAlign}
              onChange={(textAlign) => update({ textAlign })}
            />
          </Setting>

          <Setting name="wordSpacing" exclude={exclude}>
            <MeasureRow
              label="Word spacing"
              ariaLabel="Word spacing"
              step="0.1"
              value={current.wordSpacing}
              unit={current.wordSpacingUnit}
              inherited={inherited.wordSpacing}
              inheritedUnit={inherited.wordSpacingUnit}
              onValue={(raw) => setMeasure("wordSpacing", raw)}
              onUnit={(wordSpacingUnit) => update({ wordSpacingUnit })}
            />
          </Setting>

          <Setting name="textDecorationColor" exclude={exclude}>
            <ColorRow
              label="Line color"
              value={current.textDecorationColor}
              inherited={inherited.textDecorationColor}
              onChange={(textDecorationColor) => update({ textDecorationColor })}
            />
          </Setting>

          <Setting name="textDecorationThickness" exclude={exclude}>
            <MeasureRow
              label="Thickness"
              ariaLabel="Decoration thickness"
              value={current.textDecorationThickness}
              unit={current.textDecorationThicknessUnit}
              inherited={inherited.textDecorationThickness}
              inheritedUnit={inherited.textDecorationThicknessUnit}
              onValue={(raw) => setMeasure("textDecorationThickness", raw)}
              onUnit={(textDecorationThicknessUnit) => update({ textDecorationThicknessUnit })}
            />
          </Setting>

          <Setting name="textUnderlineOffset" exclude={exclude}>
            <MeasureRow
              label="Line offset"
              ariaLabel="Underline offset"
              value={current.textUnderlineOffset}
              unit={current.textUnderlineOffsetUnit}
              inherited={inherited.textUnderlineOffset}
              inheritedUnit={inherited.textUnderlineOffsetUnit}
              onValue={(raw) => setMeasure("textUnderlineOffset", raw)}
              onUnit={(textUnderlineOffsetUnit) => update({ textUnderlineOffsetUnit })}
            />
          </Setting>

          <Setting name="textWrap" exclude={exclude}>
            <ChoiceRow
              label="Wrap"
              ariaLabel="Text wrap"
              options={TEXT_WRAPS}
              value={current.textWrap}
              inherited={inherited.textWrap}
              onChange={(textWrap) => update({ textWrap })}
            />
          </Setting>

          <Setting name="lineClamp" exclude={exclude}>
            <Row label="Line clamp">
              <input
                type="number"
                min={1}
                max={MAX_LINE_CLAMP}
                step={1}
                aria-label="Line clamp"
                placeholder={hint(inherited.lineClamp) ?? "–"}
                value={current.lineClamp ?? ""}
                onChange={(event) => setNumber("lineClamp", event.target.value)}
                className={size.field}
              />
            </Row>
          </Setting>

          <Setting name="whiteSpace" exclude={exclude}>
            <ChoiceRow
              label="White space"
              ariaLabel="White space"
              options={WHITE_SPACES}
              value={current.whiteSpace}
              inherited={inherited.whiteSpace}
              onChange={(whiteSpace) => update({ whiteSpace })}
            />
          </Setting>

          <Setting name="wordBreak" exclude={exclude}>
            <ChoiceRow
              label="Word break"
              ariaLabel="Word break"
              options={WORD_BREAKS}
              value={current.wordBreak}
              inherited={inherited.wordBreak}
              onChange={(wordBreak) => update({ wordBreak })}
            />
          </Setting>
        </TypographyWindow>
        </SizeContext.Provider>
      )}
    </div>
  );
}
