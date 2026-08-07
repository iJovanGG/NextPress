"use client";

import { jsonFieldValue } from "../emptyOf";
import { useEffect, useState, type ReactNode } from "react";
import type { IconListItem } from "NextPress/icons/iconListAction";
import { keepIconPreview, loadIconPreview } from "../iconPreviews";
import { controlHook, type IconControlConfig, type IconControlSetting } from "../types";
import { ResetIcon } from "NextPress/cpanel-components/icons";
import ColorControl from "./ColorControl";
import IconPickerModal from "./IconPickerModal";

const NO_ICON: IconControlSetting = { name: "", width: 24, height: 24, color: "" };
const DEFAULT_STROKE_WIDTH = 1.5;

const inputClasses =
  "w-full min-w-0 rounded border border-gray-300 bg-white px-1 py-1 text-xs text-gray-900 outline-none focus:border-primary disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100";

// The SVG code of a saved icon, loaded once for each name in the tab. Empty until it arrives.
function useIconPreview(name: string): string {
  const [loaded, setLoaded] = useState<{ name: string; svg: string }>({ name: "", svg: "" });

  useEffect(() => {
    if (name === "") return;

    let cancelled = false;
    loadIconPreview(name)
      .then((svg) => {
        if (!cancelled) setLoaded({ name, svg });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [name]);

  return loaded.name === name ? loaded.svg : "";
}

// A number at or above the minimum, whole by default. What is typed stays in the field until it is valid or the field loses focus.
function SizeInput({
  label,
  value,
  disabled,
  min = 1,
  step = 1,
  whole = true,
  onChange,
}: {
  label?: string;
  value: number;
  disabled?: boolean;
  min?: number;
  step?: number;
  whole?: boolean;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | undefined>(undefined);

  const type = (text: string) => {
    const size = Number(text);
    if (text !== "" && (!whole || Number.isInteger(size)) && size >= min) {
      setDraft(undefined);
      onChange(size);
    } else {
      setDraft(text);
    }
  };

  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      {label !== undefined && <span className="text-[9px] uppercase tracking-wide text-gray-400">{label}</span>}
      <input
        type="number"
        min={min}
        step={step}
        value={draft ?? String(value)}
        disabled={disabled}
        onChange={(event) => type(event.target.value)}
        onBlur={() => setDraft(undefined)}
        className={inputClasses}
      />
    </label>
  );
}

function ClearButton({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="shrink-0 rounded px-2 py-1 text-sm text-gray-500 hover:text-gray-800 disabled:opacity-50 dark:hover:text-gray-200"
    >
      ×
    </button>
  );
}

// A part of the value with its label and, when it is not at its default, a reset icon at the end of the
// label line, as the padding and margin fields have.
function Part({
  label,
  resetLabel,
  resetTitle,
  canReset,
  disabled,
  onReset,
  children,
}: {
  label: string;
  resetLabel: string;
  resetTitle: string;
  canReset: boolean;
  disabled?: boolean;
  onReset: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center justify-between gap-2 text-theme-xs font-medium text-gray-700 dark:text-gray-400">
        {label}
        {canReset && (
          <button
            type="button"
            aria-label={resetLabel}
            title={resetTitle}
            disabled={disabled}
            onClick={onReset}
            className="flex size-5 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <ResetIcon className="size-3.5" />
          </button>
        )}
      </span>
      {children}
    </div>
  );
}

// An icon from the library, with its size and color. The width, the height and
// the color are under the button.
export default function IconControl({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  hideSize = false,
  hideColor = false,
  hideStroke = false,
  onChange,
}: IconControlConfig) {
  const [open, setOpen] = useState(false);
  const current = value ?? fallback ?? NO_ICON;
  const preview = useIconPreview(current.name);
  const [linked, setLinked] = useState(current.width === current.height);
  const change = (part: Partial<IconControlSetting>) => onChange({ ...current, ...part });
  const setWidth = (width: number) => change(linked ? { width, height: width } : { width });
  const setHeight = (height: number) => change(linked ? { width: height, height } : { height });
  const toggleLink = () => {
    setLinked(!linked);
    if (!linked) change({ height: current.width });
  };

  // Only an outline icon has a stroke.
  const hasStroke = current.name !== "" && !current.name.endsWith("-solid");
  const strokeWidth = current.strokeWidth ?? fallback?.strokeWidth ?? DEFAULT_STROKE_WIDTH;

  // The size that the clear button returns to.
  const defaultSize = { width: (fallback ?? NO_ICON).width, height: (fallback ?? NO_ICON).height };
  const sizeIsDefault = current.width === defaultSize.width && current.height === defaultSize.height;

  const pick = (item: IconListItem) => {
    keepIconPreview(item.name, item.svg);
    change({ name: item.name });
    setOpen(false);
  };

  return (
    <div className={`${controlHook(styleType, "icon")} flex flex-col gap-2`}>
      <input type="hidden" name={name} value={jsonFieldValue({ type: "icon" }, value)} />

      <div className="flex items-center gap-2">
        <button
          type="button"
          id={id}
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-dashed border-gray-300 bg-white p-1.5 text-left text-xs text-gray-700 hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
        >
          {current.name === "" ? (
            <span className="px-1 py-2.5">Select icon</span>
          ) : (
            <>
              <span
                className="flex size-8 shrink-0 items-center justify-center rounded bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 [&>svg]:size-5"
                dangerouslySetInnerHTML={{ __html: preview }}
              />
              <span className="truncate">{current.name}</span>
            </>
          )}
        </button>
        {current.name !== "" && <ClearButton label="Clear icon" disabled={disabled} onClick={() => change({ name: "" })} />}
      </div>

      {open && <IconPickerModal selected={current.name} onPick={pick} onClose={() => setOpen(false)} />}

      {!hideSize && (
        <Part
          label="Size"
          resetLabel="Clear size"
          resetTitle="Reset to the default size"
          canReset={!sizeIsDefault}
          disabled={disabled}
          onReset={() => change(defaultSize)}
        >
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <SizeInput label="W" value={current.width} disabled={disabled} onChange={setWidth} />
            <button
              type="button"
              role="switch"
              aria-checked={linked}
              aria-label="Link width and height"
              disabled={disabled}
              title={linked ? "Width and height linked" : "Width and height independent"}
              onClick={toggleLink}
              className={`mb-0.5 flex size-6 shrink-0 items-center justify-center rounded border disabled:opacity-50 ${
                linked ? "border-primary text-primary" : "border-gray-300 text-gray-400 dark:border-gray-700"
              }`}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3 fill-current">
                <path d="M6.5 9.5a3 3 0 0 1 0-4.24l1.77-1.77a3 3 0 0 1 4.24 4.24l-.88.89-1.06-1.06.88-.89a1.5 1.5 0 0 0-2.12-2.12L7.56 6.32A1.5 1.5 0 0 0 7.56 8.44zM9.5 6.5a3 3 0 0 1 0 4.24l-1.77 1.77a3 3 0 0 1-4.24-4.24l.88-.89 1.06 1.06-.88.89a1.5 1.5 0 0 0 2.12 2.12l1.77-1.77A1.5 1.5 0 0 0 8.44 7.56z" />
              </svg>
            </button>
            <SizeInput label="H" value={current.height} disabled={disabled} onChange={setHeight} />
          </div>
        </Part>
      )}

      {!hideStroke && hasStroke && (
        <Part
          label="Stroke width"
          resetLabel="Clear stroke width"
          resetTitle="Use the default stroke width"
          canReset={current.strokeWidth !== undefined}
          disabled={disabled}
          onReset={() => change({ strokeWidth: undefined })}
        >
          <SizeInput
            value={strokeWidth}
            disabled={disabled}
            min={0.25}
            step={0.25}
            whole={false}
            onChange={(width) => change({ strokeWidth: width })}
          />
        </Part>
      )}

      {!hideColor && (
        <Part
          label="Color"
          resetLabel="Clear color"
          resetTitle="Use the text color"
          canReset={current.color !== ""}
          disabled={disabled}
          onReset={() => change({ color: "" })}
        >
          {/* No name: the icon control posts the whole value, so this field posts nothing. */}
          <ColorControl
            type="color"
            name=""
            value={current.color === "" ? undefined : current.color}
            disabled={disabled}
            styleType="compact"
            onChange={(color) => change({ color: color ?? "" })}
          />
        </Part>
      )}
    </div>
  );
}
