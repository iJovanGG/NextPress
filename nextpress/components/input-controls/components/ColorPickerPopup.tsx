"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { usePopupPlacement } from "../popupPlacement";
import { colorAlpha, hexToHsv, hsvToHex, parseColor, withAlpha, type Hsv } from "../colorSwatch";
import { resolveColor, useSiteColors, type SiteColor } from "../siteColors";

// A window that holds a color control uses it to tell a click on the popup from a click outside.
export const COLOR_PICKER_LABEL = "Color picker";

const WIDTH = 240;
const LIST_WIDTH = 160;

const CHECKERBOARD = "repeating-conic-gradient(#d1d5db 0% 25%, #ffffff 0% 50%) 0 0 / 8px 8px";
const INPUT =
  "min-w-0 rounded-lg border border-gray-300 bg-transparent px-2 py-1 text-theme-xs text-gray-800 focus:border-primary/50 focus:outline-hidden dark:border-gray-700 dark:text-white/90";

const percent = (value: number) => Math.max(0, Math.min(100, value));

// The popup of a color control: the color area, the hue and opacity sliders, a hex input and an
// opacity input. It sits in the body, so a panel that scrolls does not cut it.
export default function ColorPickerPopup({
  anchor,
  value,
  siteColorName,
  alpha,
  onChange,
  onClose,
}: {
  anchor: HTMLElement | null;
  // The color to show. A variable is already resolved to its color.
  value: string | undefined;
  // The variable name when the stored value is a var(). The list marks that item.
  siteColorName: string | undefined;
  // Shows the opacity slider and input.
  alpha: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(parseColor(value)?.hex ?? "#000000"));
  const [opacity, setOpacity] = useState(() => colorAlpha(value));
  // What is typed stays until the input loses focus, so a half typed hex is not rewritten.
  const [draft, setDraft] = useState<string>();
  const siteColors = useSiteColors();
  const popup = useRef<HTMLDivElement>(null);
  const width = siteColors.length > 0 ? WIDTH + LIST_WIDTH : WIDTH;
  const style = usePopupPlacement(anchor, popup, width);

  // A variable resolves when the list arrives, which can be after the popup opens.
  useEffect(() => {
    const parsed = siteColorName === undefined ? undefined : parseColor(value);
    if (!parsed) return;
    setHsv(hexToHsv(parsed.hex));
    setOpacity(parsed.alpha);
  }, [siteColorName, value]);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const away = (event: Event) => {
      const target = event.target as Node;
      if (!popup.current?.contains(target) && !anchor?.contains(target)) onClose();
    };
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    // The scroll of the site color list is inside the popup, so it does not close it.
    const scrolled = (event: Event) => {
      if (!popup.current?.contains(event.target as Node)) onClose();
    };
    // The popup does not follow a swatch that moves, so it closes.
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

  const hex = hsvToHex(hsv);
  const emit = (nextHsv: Hsv, nextOpacity: number) => {
    setHsv(nextHsv);
    setOpacity(nextOpacity);
    onChange(withAlpha(hsvToHex(nextHsv), nextOpacity));
  };

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const rect = area.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const s = percent(((event.clientX - rect.left) / rect.width) * 100);
    const v = percent(100 - ((event.clientY - rect.top) / rect.height) * 100);
    emit({ ...hsv, s, v }, opacity);
  };

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 1;
    const change: Record<string, Partial<Hsv>> = {
      ArrowLeft: { s: percent(hsv.s - step) },
      ArrowRight: { s: percent(hsv.s + step) },
      ArrowUp: { v: percent(hsv.v + step) },
      ArrowDown: { v: percent(hsv.v - step) },
    };
    const keyChange = change[event.key];
    if (!keyChange) return;
    event.preventDefault();
    emit({ ...hsv, ...keyChange }, opacity);
  };

  const typeHex = (text: string) => {
    setDraft(text);
    const typed = parseColor(text);
    if (!typed) return;
    const nextOpacity = typed.explicitAlpha && alpha ? typed.alpha : opacity;
    emit(hexToHsv(typed.hex), nextOpacity);
  };

  // The picker shows the color of the item. The saved value is the variable.
  const pickSiteColor = ({ varName }: SiteColor) => {
    const parsed = parseColor(resolveColor(`var(${varName})`, siteColors));
    if (parsed) {
      setHsv(hexToHsv(parsed.hex));
      setOpacity(parsed.alpha);
    }
    onChange(`var(${varName})`);
  };

  const typeOpacity = (text: string) => {
    const typed = Number(text);
    if (text !== "" && Number.isFinite(typed)) emit(hsv, percent(typed) / 100);
  };

  return createPortal(
    <div
      ref={popup}
      role="dialog"
      aria-label={COLOR_PICKER_LABEL}
      style={style}
      className="fixed z-[60] flex gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3">
      <div
        ref={area}
        role="slider"
        aria-label="Saturation and brightness"
        aria-valuetext={`Saturation ${Math.round(hsv.s)}%, brightness ${Math.round(hsv.v)}%`}
        aria-valuenow={Math.round(hsv.s)}
        tabIndex={0}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          pick(event);
        }}
        onPointerMove={(event) => {
          if (event.buttons === 1) pick(event);
        }}
        onKeyDown={move}
        style={{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }}
        className="relative h-36 w-full cursor-crosshair touch-none rounded-lg"
      >
        <div className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-r from-white to-transparent" />
        <div className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-t from-black to-transparent" />
        <span
          aria-hidden="true"
          style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%`, backgroundColor: hex }}
          className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md ring-1 ring-black/30"
        />
      </div>

      <input
        type="range"
        aria-label="Hue"
        min={0}
        max={360}
        value={Math.round(hsv.h)}
        onChange={(event) => emit({ ...hsv, h: Number(event.target.value) }, opacity)}
        style={{ background: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" }}
        className="h-3 w-full cursor-pointer appearance-none rounded-full"
      />

      {alpha && (
        <input
          type="range"
          aria-label="Opacity slider"
          min={0}
          max={100}
          value={Math.round(opacity * 100)}
          onChange={(event) => emit(hsv, Number(event.target.value) / 100)}
          style={{ background: `linear-gradient(to right, transparent, ${hex}), ${CHECKERBOARD}` }}
          className="h-3 w-full cursor-pointer appearance-none rounded-full"
        />
      )}

      <div className="flex items-center gap-2">
        <input
          type="text"
          aria-label="Hex"
          value={draft ?? hex}
          spellCheck={false}
          onChange={(event) => typeHex(event.target.value)}
          onBlur={() => setDraft(undefined)}
          className={`${INPUT} flex-1`}
        />
        {alpha && (
          <label className="flex shrink-0 items-center gap-1 text-theme-xs text-gray-500 dark:text-gray-400">
            <input
              type="number"
              aria-label="Opacity"
              min={0}
              max={100}
              step={1}
              value={Math.round(opacity * 100)}
              onChange={(event) => typeOpacity(event.target.value)}
              className={`${INPUT} w-16`}
            />
            %
          </label>
        )}
      </div>
      </div>

      {siteColors.length > 0 && (
        // The list takes the height of the picker and scrolls inside it.
        <div className="relative w-36 shrink-0">
          <ul aria-label="Site colors" className="absolute inset-0 m-0 flex list-none flex-col gap-1 overflow-y-auto p-0">
            {siteColors.map((color) => (
              <li key={color.varName}>
                <button
                  type="button"
                  title={color.varName}
                  aria-current={color.varName === siteColorName ? "true" : undefined}
                  onClick={() => pickSiteColor(color)}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-left text-theme-xs text-gray-700 hover:bg-gray-100 aria-[current=true]:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5 dark:aria-[current=true]:bg-white/10"
                >
                  <span
                    aria-hidden="true"
                    style={{ background: `linear-gradient(${color.value}, ${color.value}), ${CHECKERBOARD}` }}
                    className="size-5 shrink-0 rounded border border-gray-300 dark:border-gray-700"
                  />
                  <span className="truncate">{color.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>,
    document.body
  );
}
