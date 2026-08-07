import type { CanvasNode } from "NextPress/documents/tree";
import { isRecord } from "NextPress/helpers/isRecord";
import { styleValues, type StyleMap, type StyleMode, type StylePart } from "NextPress/documents/styleMap";
import { mergeLayers } from "NextPress/page-builder/resolvedStyles";
import { VIEWPORTS, type Viewport } from "NextPress/page-builder/viewports";
import { canvasScoped } from "NextPress/components/input-controls/canvasScope";
import { NextpressMedia } from "NextPress/media/NextpressMedia";
import { VARIANT_LABELS } from "NextPress/media/uploadFlags";
import type { PublicPickedMedia } from "NextPress/media/pickedMedia";
import type {
  ElementSettingField,
  SettingsValues,
  TypographyPart,
  TypographyVariables,
} from "./settingsTypes";
import {
  LENGTH_UNITS,
  TRANSFORM_ORIGINS,
  TRANSITION_PROPERTIES,
  TRANSITION_TIMINGS,
  type LengthControlConfig,
} from "NextPress/components/input-controls/types";
import { parseAttributes, type AttributeMap } from "NextPress/components/input-controls/attributeList";
import { scanCss, type ScanCssOptions } from "NextPress/components/input-controls/cssSource";
import { canvasAtRule, canvasUnits } from "./canvasCustomCss";
import {
  attributeSettings,
  ENTRANCE_ANIMATIONS,
  hostStyleSettings,
  THIS_KEYWORD,
} from "./styleSettings";
import { isSafeColor, typographyDeclarations, typographyParts } from "NextPress/components/input-controls/typography";
import { defaultValues, visibleFields } from "./settings";
import { CONTAINER_TRACK_VARIABLES } from "NextPress/page-builder/elements/container";

// One generator for the builder canvas and the saved page stylesheet, so the
// two cannot disagree. Only the values of the style map become rules; defaults
// live in the global stylesheet, under zero-specificity selectors.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SIDES = ["top", "right", "bottom", "left"] as const;

type LengthRules = Pick<LengthControlConfig, "min" | "max" | "units" | "allowAuto">;

// The class for one node, from the uuid that ends its key. A key without one
// (a legacy document) gives no class, so that node gets no page CSS.
export function nodeClass(key: string): string | undefined {
  const uuid = key.slice(-36);
  return UUID.test(uuid) ? `np-${uuid.toLowerCase()}` : undefined;
}

// The class the canvas gives the selected element in hover mode, so its hover
// rules show without the mouse.
export const HOVER_PREVIEW = "np-hover-preview";

// The class every instance of an element type shares, for default rules.
export function typeClass(elementId: string): string {
  return `np-${elementId.toLowerCase().replace(/[^a-z0-9_-]/g, "-")}`;
}

// A text attribute only when it matches its field's regex. The save does not
// check element settings, so the renderers check here.
function attribute(node: Pick<CanvasNode, "settings">, key: string): string | undefined {
  const field = attributeSettings.find((entry) => entry.key === key);
  const value = node.settings[key];
  if (field?.type !== "text" || !field.regex || typeof value !== "string") return undefined;
  return new RegExp(field.regex).test(value) ? value.trim() : undefined;
}

// The class of a box with a background video. The global CSS positions the box
// and hides the video unless the page CSS shows it.
export const BACKGROUND_VIDEO_BOX = "np-bg-video-box";

// The author's CSS classes come after the type and node classes.
export function elementClasses(node: Pick<CanvasNode, "key" | "elementId" | "settings">): string {
  const own = nodeClass(node.key);
  const custom = attribute(node, "cssClasses");
  const video = backgroundVideoOf(node) ? BACKGROUND_VIDEO_BOX : undefined;
  return [typeClass(node.elementId), own, video, ...(custom ? custom.split(/\s+/) : [])]
    .filter(Boolean)
    .join(" ");
}

// A picked file of the media type, with a safe key for its full file.
function pickedFile(raw: unknown, typePrefix: string): PublicPickedMedia | undefined {
  if (!isRecord(raw) || typeof raw.mimeType !== "string" || !raw.mimeType.startsWith(typePrefix)) return undefined;
  if (!isRecord(raw.sizes) || !safeSize(raw.sizes.full)) return undefined;
  return raw as unknown as PublicPickedMedia;
}

// The URLs of the node's background video and its poster. Each Type value
// writes --np-bg-video, so the video shows only on the viewports of Type video.
export function backgroundVideoOf(node: Pick<CanvasNode, "settings">): { src: string; poster?: string } | undefined {
  const video = pickedFile(node.settings.backgroundVideo, "video/");
  if (!video) return undefined;
  const poster = pickedFile(node.settings.backgroundVideoPoster, "image/");
  return { src: new NextpressMedia(video).url(), poster: poster && new NextpressMedia(poster).url("large") };
}

// The author's CSS ID and custom attributes, for the element's box.
// A line the validator refuses is left out here too.
export function elementAttributes(node: Pick<CanvasNode, "settings">): AttributeMap {
  const id = attribute(node, "cssId");
  const raw = node.settings.customAttributes;
  const custom = typeof raw === "string" ? parseAttributes(raw).attributes : {};
  return { ...custom, ...(id ? { id } : {}) };
}

// `fields` are the settings of the node's element, from withStyleSettings; its
// element style settings write their variables. Their conditions read `settings`.
export type StyledNode = Pick<CanvasNode, "key" | "elementId"> & {
  settings?: SettingsValues;
  fields?: ElementSettingField[];
};

type Declarations = [string, string][];
type Declare = (raw: unknown, settings: SettingsValues) => Declarations;

function styleField(key: string) {
  return hostStyleSettings.find((entry) => entry.key === key);
}

// The keys are camelCase CSS property names.
function cssProperty(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function inRange(value: unknown, { min = -Infinity, max = Infinity }: { min?: number; max?: number }): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

// `property` names the declaration for one side.
function dimensions(
  key: string,
  property = (side: string) => `${cssProperty(key)}-${side}`
) {
  const field = styleField(key);
  const range = field?.type === "dimensions" ? field : {};

  return (raw: unknown): Declarations => {
    if (!raw || typeof raw !== "object") return [];

    const value = raw as Record<string, unknown>;
    const unit = value.unit ?? "px";
    const units: readonly string[] = (field?.type === "dimensions" && field.units) || LENGTH_UNITS;
    if (typeof unit !== "string" || !units.includes(unit)) return [];

    return SIDES.filter((side) => inRange(value[side], range)).map((side) => [
      property(side),
      `${value[side]}${unit}`,
    ]);
  };
}

// A length value as CSS, or undefined when it fails the field's rules.
export function lengthToCss(field: LengthRules, raw: unknown): string | undefined {
  if (raw === "auto") return field.allowAuto ? "auto" : undefined;
  if (!raw || typeof raw !== "object") return undefined;

  const { size, unit } = raw as { size?: unknown; unit?: unknown };
  const units: readonly string[] = field.units ?? LENGTH_UNITS;
  if (typeof unit !== "string" || !units.includes(unit)) return undefined;

  return inRange(size, field) ? `${size}${unit}` : undefined;
}

function length(key: string, property = cssProperty(key)) {
  const field = styleField(key);

  return (raw: unknown): Declarations => {
    const css = field?.type === "length" ? lengthToCss(field, raw) : undefined;
    return css ? [[property, css]] : [];
  };
}

function color(key: string, property = cssProperty(key)) {
  return (raw: unknown): Declarations => (isSafeColor(raw) ? [[property, raw]] : []);
}

// Offsets from -100 to 100 and a blur up to 100, in px. A missing number is 0.
function shadowNumbers(
  value: Record<string, unknown>,
  ranges: Record<string, { min: number; max: number }>
): string[] | undefined {
  const numbers: string[] = [];
  for (const [part, range] of Object.entries(ranges)) {
    const raw = value[part] ?? 0;
    if (!inRange(raw, range)) return undefined;
    numbers.push(`${raw}px`);
  }
  return numbers;
}

const OFFSET = { min: -100, max: 100 };
const BLUR = { min: 0, max: 100 };

function textShadow(raw: unknown): Declarations {
  if (!raw || typeof raw !== "object") return [];

  const value = raw as Record<string, unknown>;
  const numbers = shadowNumbers(value, { x: OFFSET, y: OFFSET, blur: BLUR });
  if (!numbers) return [];
  if (value.color !== undefined && !isSafeColor(value.color)) return [];

  return [["text-shadow", [...numbers, value.color].filter(Boolean).join(" ")]];
}

function numberRange(key: string) {
  const field = styleField(key);
  return field?.type === "number" ? field : {};
}

function number(key: string, property = cssProperty(key)) {
  const range = numberRange(key);

  return (raw: unknown): Declarations =>
    inRange(raw, range) ? [[property, String(raw)]] : [];
}

function wholeNumber(key: string) {
  const range = numberRange(key);

  return (raw: unknown): Declarations =>
    Number.isInteger(raw) && inRange(raw, range) ? [[cssProperty(key), String(raw)]] : [];
}

// A whole number of grid cells, as `span N`.
function span(key: string) {
  const range = numberRange(key);

  return (raw: unknown): Declarations =>
    Number.isInteger(raw) && inRange(raw, range) ? [[cssProperty(key), `span ${raw}`]] : [];
}

// A select value, only when it is one of the field's options.
function choice(key: string) {
  const field = styleField(key);
  const allowed =
    field?.type === "select" && Array.isArray(field.options)
      ? field.options.map((option) => option.value)
      : [];

  return (raw: unknown): Declarations =>
    typeof raw === "string" && allowed.includes(raw) ? [[cssProperty(key), raw]] : [];
}

// Every type writes it, so a narrower viewport can hide a wider one's video.
function backgroundType(raw: unknown): Declarations {
  if (choice("backgroundType")(raw).length === 0) return [];
  return [["--np-bg-video", raw === "video" ? "block" : "none"]];
}

const ANGLE = { min: 0, max: 360 };
const STOP = { min: 0, max: 100 };

// Both colors are needed; a missing stop is the gradient's end.
function backgroundGradient(raw: unknown): Declarations {
  if (!raw || typeof raw !== "object") return [];

  const { type = "linear", angle = 180, from, fromStop = 0, to, toStop = 100 } =
    raw as Record<string, unknown>;
  if (!isSafeColor(from) || !isSafeColor(to)) return [];
  if (!inRange(fromStop, STOP) || !inRange(toStop, STOP)) return [];

  const stops = `${from} ${fromStop}%, ${to} ${toStop}%`;
  if (type === "radial") return [["background-image", `radial-gradient(circle, ${stops})`]];
  if (type !== "linear" || !inRange(angle, ANGLE)) return [];

  return [["background-image", `linear-gradient(${angle}deg, ${stops})`]];
}

// Text clip still needs the prefix in some browsers.
function backgroundClip(raw: unknown): Declarations {
  const declarations = choice("backgroundClip")(raw);
  return raw === "text" && declarations.length > 0
    ? [["-webkit-background-clip", "text"], ...declarations]
    : declarations;
}

// Media keys are built by the server from a uuid folder; anything else, such as
// a quote, could end the url() and add rules.
const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

function safeSize(raw: unknown): { key: string; width?: number } | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { key, width } = raw as { key?: unknown; width?: unknown };
  if (typeof key !== "string" || !SAFE_KEY.test(key) || key.includes("..")) return undefined;
  return { key, width: typeof width === "number" && width > 0 ? width : undefined };
}

// A plain url() first, for a browser that does not know image-set(). Then the
// base as 1x and each larger size at its width over the base width.
function backgroundImage(raw: unknown, settings: SettingsValues): Declarations {
  if (!raw || typeof raw !== "object") return [];

  const sizes = (raw as { sizes?: unknown }).sizes;
  if (!sizes || typeof sizes !== "object") return [];
  const byLabel = sizes as Record<string, unknown>;

  const chosen = settings.backgroundBaseSize ?? "full";
  if (typeof chosen !== "string" || !VARIANT_LABELS.includes(chosen)) return [];
  const baseLabel = byLabel[chosen] ? chosen : "full";
  const base = safeSize(byLabel[baseLabel]);
  if (!base) return [];

  const media = new NextpressMedia(raw as PublicPickedMedia);
  const url = (label: string) => `url("${media.url(label)}")`;
  const fallback: Declarations = [["background-image", url(baseLabel)]];
  if (!base.width) return fallback;

  const densities = new Map<number, string>();
  for (const label of Object.keys(byLabel)) {
    const size = safeSize(byLabel[label]);
    if (!size?.width || size.width <= base.width) continue;
    const density = Math.round((size.width / base.width) * 100) / 100;
    if (!densities.has(density)) densities.set(density, label);
  }
  if (densities.size === 0) return fallback;

  const candidates = [...densities]
    .sort(([a], [b]) => a - b)
    .map(([density, label]) => `${url(label)} ${density}x`);

  return [
    ...fallback,
    ["background-image", `image-set(${[`${url(baseLabel)} 1x`, ...candidates].join(", ")})`],
  ];
}

// The width over the height of the shown image file, for ParallaxObserver.
function parallaxRatio(settings: SettingsValues): Declarations {
  const sizes = isRecord(settings.backgroundImage) ? settings.backgroundImage.sizes : undefined;
  if (!isRecord(sizes)) return [];

  const chosen = typeof settings.backgroundBaseSize === "string" ? settings.backgroundBaseSize : "full";
  const shown = sizes[chosen] ?? sizes.full;
  const { width, height } = isRecord(shown) ? shown : {};
  if (!inRange(width, { min: 1 }) || !inRange(height, { min: 1 })) return [];
  return [["--np-parallax-ratio", String(width / height)]];
}

// The image as tall as the box plus its travel, moved by the np-parallax keyframes from the
// first paint. ParallaxObserver corrects a box so wide that the width sets the size.
// shortcut: no motion in a browser without scroll-driven animations (Firefox), add a scroll-event fallback if that matters.
function backgroundParallax(raw: unknown, settings: SettingsValues): Declarations {
  const speed = number("backgroundParallax", "--np-parallax")(raw);
  if (typeof raw !== "number" || speed.length === 0 || raw === 0) return speed;

  return [
    ...speed,
    ["background-size", `auto calc(100% + ${raw / 100} * (100vh + 100%))`],
    ["--np-parallax-name", "np-parallax"],
    ["animation", "var(--np-parallax-name) auto linear both"],
    ["animation-timeline", "view()"],
    ...parallaxRatio(settings),
  ];
}

const SPREAD = { min: -100, max: 100 };

function boxShadow(raw: unknown): Declarations {
  if (!raw || typeof raw !== "object") return [];

  const value = raw as Record<string, unknown>;
  const numbers = shadowNumbers(value, { x: OFFSET, y: OFFSET, blur: BLUR, spread: SPREAD });
  if (!numbers) return [];
  if (value.color !== undefined && !isSafeColor(value.color)) return [];
  if (value.inset !== undefined && typeof value.inset !== "boolean") return [];

  const parts = [value.inset ? "inset" : undefined, ...numbers, value.color];
  return [["box-shadow", parts.filter(Boolean).join(" ")]];
}

const MOVE = { min: -2000, max: 2000 };

// Each part as a CSS function, in a fixed order. A part that fails its range
// drops the whole transform.
const TRANSFORM_PARTS: [string, (raw: unknown) => string | undefined][] = [
  ["moveX", (raw) => wrap("translateX", lengthToCss(MOVE, raw))],
  ["moveY", (raw) => wrap("translateY", lengthToCss(MOVE, raw))],
  ["rotate", (raw) => (inRange(raw, { min: -360, max: 360 }) ? `rotate(${raw}deg)` : undefined)],
  ["scale", (raw) => (inRange(raw, { min: 0, max: 10 }) ? `scale(${raw})` : undefined)],
  ["skewX", (raw) => (inRange(raw, { min: -89, max: 89 }) ? `skewX(${raw}deg)` : undefined)],
  ["skewY", (raw) => (inRange(raw, { min: -89, max: 89 }) ? `skewY(${raw}deg)` : undefined)],
];

function wrap(name: string, css: string | undefined): string | undefined {
  return css && css !== "auto" ? `${name}(${css})` : undefined;
}

function transform(raw: unknown): Declarations {
  if (!raw || typeof raw !== "object") return [];

  const value = raw as Record<string, unknown>;
  const functions: string[] = [];
  for (const [part, toCss] of TRANSFORM_PARTS) {
    if (value[part] === undefined) continue;
    const css = toCss(value[part]);
    if (!css) return [];
    functions.push(css);
  }

  const { origin } = value;
  if (origin !== undefined && !TRANSFORM_ORIGINS.includes(origin as never)) return [];

  return [
    ...(functions.length > 0 ? [["transform", functions.join(" ")] as [string, string]] : []),
    ...(origin ? [["transform-origin", origin as string] as [string, string]] : []),
  ];
}

// Each part with its range and unit. A part that fails drops the whole filter.
const FILTER_PARTS: [string, string, { min: number; max: number }, string][] = [
  ["blur", "blur", { min: 0, max: 100 }, "px"],
  ["brightness", "brightness", { min: 0, max: 400 }, "%"],
  ["contrast", "contrast", { min: 0, max: 400 }, "%"],
  ["saturation", "saturate", { min: 0, max: 400 }, "%"],
  ["hue", "hue-rotate", { min: -360, max: 360 }, "deg"],
];

function filter(property: string) {
  return (raw: unknown): Declarations => {
    if (!raw || typeof raw !== "object") return [];

    const value = raw as Record<string, unknown>;
    const functions: string[] = [];
    for (const [part, name, range, unit] of FILTER_PARTS) {
      if (value[part] === undefined) continue;
      if (!inRange(value[part], range)) return [];
      functions.push(`${name}(${value[part]}${unit})`);
    }

    return functions.length > 0 ? [[property, functions.join(" ")]] : [];
  };
}

const MS = { min: 0, max: 10000 };

// One transition, with "all", "ease" and 0 ms for a missing part. A part that
// is not valid drops the whole value.
function transition(raw: unknown): Declarations {
  if (!raw || typeof raw !== "object") return [];

  const { property = "all", duration = 0, timing = "ease", delay = 0 } = raw as Record<string, unknown>;
  if (!TRANSITION_PROPERTIES.includes(property as never)) return [];
  if (!TRANSITION_TIMINGS.includes(timing as never)) return [];
  if (!inRange(duration, MS) || !inRange(delay, MS)) return [];

  return [["transition", `${property} ${duration}ms ${timing} ${delay}ms`]];
}

// The radius value keeps the side names; each holds one corner, clockwise
// from the top left.
const CORNERS: Record<string, string> = {
  top: "top-left",
  right: "top-right",
  bottom: "bottom-right",
  left: "bottom-left",
};

// Each Advanced tab key with what it writes, in the order of the rule.
const DECLARATIONS: Record<string, Declare> = {
  padding: dimensions("padding"),
  margin: dimensions("margin"),
  width: length("width"),
  height: length("height"),
  minWidth: length("minWidth"),
  maxWidth: length("maxWidth"),
  minHeight: length("minHeight"),
  maxHeight: length("maxHeight"),
  aspectRatio: choice("aspectRatio"),
  overflow: choice("overflow"),
  position: choice("position"),
  inset: dimensions("inset", (side) => side),
  zIndex: wholeNumber("zIndex"),
  scrollMarginTop: length("scrollMarginTop"),
  alignSelf: choice("alignSelf"),
  justifySelf: choice("justifySelf"),
  order: wholeNumber("order"),
  flexGrow: number("flexGrow"),
  flexShrink: number("flexShrink"),
  flexBasis: length("flexBasis"),
  gridColumn: span("gridColumn"),
  gridRow: span("gridRow"),
  typography: typographyDeclarations,
  textShadow,
  textStrokeWidth: length("textStrokeWidth", "-webkit-text-stroke-width"),
  textStrokeColor: color("textStrokeColor", "-webkit-text-stroke-color"),
  backgroundType,
  backgroundColor: color("backgroundColor"),
  backgroundGradient,
  backgroundImage,
  backgroundPosition: choice("backgroundPosition"),
  backgroundSize: choice("backgroundSize"),
  backgroundRepeat: choice("backgroundRepeat"),
  backgroundAttachment: choice("backgroundAttachment"),
  backgroundParallax,
  backgroundVideoOverlay: color("backgroundVideoOverlay", "--np-bg-video-overlay"),
  backgroundBlendMode: choice("backgroundBlendMode"),
  backgroundClip,
  borderStyle: choice("borderStyle"),
  borderWidth: dimensions("borderWidth", (side) => `border-${side}-width`),
  borderColor: color("borderColor"),
  borderRadius: dimensions("borderRadius", (side) => `border-${CORNERS[side]}-radius`),
  outlineStyle: choice("outlineStyle"),
  outlineWidth: length("outlineWidth"),
  outlineColor: color("outlineColor"),
  outlineOffset: length("outlineOffset"),
  opacity: number("opacity"),
  boxShadow,
  transform,
  filter: filter("filter"),
  backdropFilter: filter("backdrop-filter"),
  transition,
  mixBlendMode: choice("mixBlendMode"),
  isolation: choice("isolation"),
  cursor: choice("cursor"),
  pointerEvents: choice("pointerEvents"),
  userSelect: choice("userSelect"),
  visibility: choice("visibility"),
};

// Fields that write one declaration from all their parts. A viewport writes
// its parts over the inherited parts, so an inherited part is not lost.
const WHOLE_VALUE = new Set([
  "textShadow",
  "backgroundGradient",
  "boxShadow",
  "transform",
  "filter",
  "backdropFilter",
  "transition",
]);

// What a viewport writes: its own values, with the parts of a whole-value
// field over the parts it inherits.
function written(own: SettingsValues, inherited: SettingsValues[], wholeValue = WHOLE_VALUE): SettingsValues {
  const values = { ...own };
  for (const key of Object.keys(own)) {
    if (!wholeValue.has(key) || !isRecord(own[key])) continue;
    values[key] = Object.assign({}, ...inherited.map((entry) => entry[key]).filter(isRecord), own[key]);
  }
  return values;
}

// The keys whose conditions pass on the resolved values.
function shownKeys(resolved: SettingsValues): Set<string> {
  return new Set(visibleFields(hostStyleSettings, resolved).map((field) => field.key));
}

// The keys that a declaration reads besides its own value.
const READS: Record<string, string[]> = {
  backgroundImage: ["backgroundBaseSize"],
  backgroundParallax: ["backgroundImage", "backgroundBaseSize"],
};

// The declarations of the written values. A field hidden by its condition
// writes nothing, the same as in the panel.
function declarationsOf(values: SettingsValues, resolved: SettingsValues, shown: Set<string>): Declarations {
  return Object.entries(DECLARATIONS).flatMap(([key, declare]) =>
    shown.has(key) && Object.hasOwn(values, key) ? declare(values[key], resolved) : []
  );
}

// Each property that the keys wrote on the wider viewports, set back to its
// initial value. `layers` are the wider values, the widest first.
function resets(keys: string[], layers: SettingsValues[], resolved: SettingsValues): Declarations {
  const merged = mergeLayers(layers);
  return keys.flatMap((key) =>
    Object.hasOwn(merged, key) ? (DECLARATIONS[key]?.(merged[key], resolved) ?? []) : []
  ).map(([property]): [string, string] => [property, "initial"]);
}

function omitted(values: SettingsValues, keys: string[]): SettingsValues {
  return Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)));
}

// The resolved value of each key that has one.
function picked(values: SettingsValues, keys: string[]): SettingsValues {
  return Object.fromEntries(keys.filter((key) => Object.hasOwn(values, key)).map((key) => [key, values[key]]));
}

type VariableCss<T extends ElementSettingField["type"]> = (
  field: Extract<ElementSettingField, { type: T }>,
  raw: unknown
) => string | undefined;

// The value of the declaration of `property`, from a host declaration function.
function valueOf(declare: Declare, property: string) {
  return (_field: unknown, raw: unknown): string | undefined =>
    declare(raw, {}).find(([name]) => name === property)?.[1];
}

// The four sides as one shorthand value. A missing side is 0.
function dimensionsShorthand(field: { min?: number; max?: number; units?: readonly string[] }, raw: unknown) {
  if (!raw || typeof raw !== "object") return undefined;

  const value = raw as Record<string, unknown>;
  const unit = value.unit ?? "px";
  if (typeof unit !== "string" || !(field.units ?? LENGTH_UNITS).includes(unit)) return undefined;

  const sides = SIDES.map((side) => value[side] ?? 0);
  return sides.every((size) => inRange(size, field)) ? sides.map((size) => `${size}${unit}`).join(" ") : undefined;
}

// The value of an element style setting as CSS, by its field type. A type
// that is not here writes nothing.
const VARIABLE_CSS: { [T in ElementSettingField["type"]]?: VariableCss<T> } = {
  select: (field, raw) =>
    typeof raw === "string" && Array.isArray(field.options) && field.options.some((option) => option.value === raw)
      ? raw
      : undefined,
  // A whole step makes a whole number field.
  number: (field, raw) =>
    inRange(raw, field) && (!Number.isInteger(field.step) || Number.isInteger(raw)) ? String(raw) : undefined,
  length: lengthToCss,
  color: (_field, raw) => (isSafeColor(raw) ? raw : undefined),
  dimensions: dimensionsShorthand,
  boxshadow: valueOf(boxShadow, "box-shadow"),
  textshadow: valueOf(textShadow, "text-shadow"),
  gradient: valueOf(backgroundGradient, "background-image"),
  filter: valueOf(filter("filter"), "filter"),
  transform: valueOf(transform, "transform"),
  transition: valueOf(transition, "transition"),
};

// The types whose parts a narrower value, a dark value or a hover value keeps
// from the value it replaces.
const WHOLE_VALUE_TYPES: string[] = [
  "dimensions",
  "boxshadow",
  "textshadow",
  "gradient",
  "filter",
  "transform",
  "transition",
];

// The variables that `values` holds, and the hover variables that
// `hoverValues` holds. A typography field writes one variable for each part.
function variableDeclarations(
  fields: ElementSettingField[],
  values: SettingsValues,
  hoverValues: SettingsValues
): Declarations {
  const declare = (field: ElementSettingField, name: string | TypographyVariables, held: SettingsValues): Declarations => {
    if (!Object.hasOwn(held, field.key)) return [];
    if (typeof name !== "string") {
      return Object.entries(typographyParts(held[field.key])).map(([part, css]): [string, string] => [
        name[part as TypographyPart],
        css,
      ]);
    }
    const toCss = VARIABLE_CSS[field.type] as VariableCss<ElementSettingField["type"]> | undefined;
    const css = toCss?.(field, held[field.key]);
    if (css === undefined) return [];
    const tracks = CONTAINER_TRACK_VARIABLES.includes(name);
    return [[name, tracks ? `repeat(${css}, minmax(0, 1fr))` : css]];
  };
  return fields.flatMap((field) => [
    ...declare(field, field.cssVariable!, values),
    ...(field.hoverCssVariable === undefined ? [] : declare(field, field.hoverCssVariable, hoverValues)),
  ]);
}

// The declarations of a target field's value. Typography writes its own
// properties; any other type writes its CSS value into `cssProperty`.
function targetDeclarations(field: ElementSettingField, raw: unknown): Declarations {
  return field.type === "typography" ? typographyDeclarations(raw) : propertyDeclarations(field, raw);
}

function propertyDeclarations(field: ElementSettingField, raw: unknown): Declarations {
  const toCss = VARIABLE_CSS[field.type] as VariableCss<ElementSettingField["type"]> | undefined;
  const css = toCss?.(field, raw);
  if (css === undefined || field.cssProperty === undefined) return [];
  return [[field.cssProperty, css]];
}

// One rule for each target, with the declarations of every target field that
// holds a value in `held`.
function targetRules(
  fields: ElementSettingField[],
  held: SettingsValues,
  selector: (target: string) => string
): string[] {
  const byTarget = new Map<string, Declarations>();
  for (const field of fields) {
    if (field.cssTarget === undefined || !Object.hasOwn(held, field.key)) continue;
    const earlier = byTarget.get(field.cssTarget) ?? [];
    const own = targetDeclarations(field, held[field.key]);
    byTarget.set(field.cssTarget, [...earlier, ...own]);
  }
  const rules: string[] = [];
  for (const [target, declarations] of byTarget) {
    const targetRule = rule(selector(target), declarations);
    if (targetRule) rules.push(targetRule);
  }
  return rules;
}

// How a hover rule selects: on the element itself, and on a target inside it.
interface HoverSelectors {
  element: (base: string) => string;
  target: (base: string, target: string) => string;
}

const PAGE_HOVER: HoverSelectors = {
  element: (base) => `${base}:hover`,
  target: (base, target) => `${base} ${target}:hover`,
};

// The canvas also shows the hover on the element that the hover mode marks.
const CANVAS_HOVER: HoverSelectors = {
  element: (base) => `${base}:hover, ${base}.${HOVER_PREVIEW}`,
  target: (base, target) => `${base} ${target}:hover, ${base}.${HOVER_PREVIEW} ${target}`,
};

// The light keys of a viewport that a wider dark value would beat on a dark
// page and that the viewport has no dark value for. The dark rules write them.
function overridden(light: SettingsValues, dark: SettingsValues, widerDark: SettingsValues[]): SettingsValues {
  return Object.fromEntries(
    Object.entries(light).filter(
      ([key]) => !Object.hasOwn(dark, key) && widerDark.some((layer) => Object.hasOwn(layer, key))
    )
  );
}

function rule(selector: string, declarations: Declarations): string | undefined {
  if (declarations.length === 0) return undefined;
  const body = declarations.map(([property, value]) => `${property}: ${value};`);
  return `${selector} { ${body.join(" ")} }`;
}

// The base selectors of a node's dark rules: under the `.dark` class of an
// ancestor, and for a system in dark mode unless the node is inside `.light`.
const DARK_CLASS = (own: string) => `.dark .${own}`;
// The canvas puts `dark` on the scope root, which a descendant selector cannot match.
const CANVAS_DARK_CLASS = (own: string) => `:scope.dark .${own}`;
const DARK_SYSTEM = (own: string) => `.${own}:not(.light *)`;
const PREFERS_DARK = "@media (prefers-color-scheme: dark)";

// The rules of one viewport in the order normal, dark, hover, dark hover; a
// condition reads the normal values.
function viewportRules(
  styles: StyleMap,
  nodes: StyledNode[],
  index: number,
  hoverSelector: HoverSelectors,
  darkClass: (own: string) => string = DARK_CLASS
): string[] {
  const normal: string[] = [];
  const dark: string[] = [];
  const darkSystem: string[] = [];
  const hover: string[] = [];
  const darkHover: string[] = [];
  const darkHoverSystem: string[] = [];

  for (const { key, settings = {}, fields = [] } of nodes) {
    const own = nodeClass(key);
    if (!own) continue;
    // Registration refuses a condition that names a per-viewport key.
    const writingFields = visibleFields(
      fields.filter((field) => field.cssVariable !== undefined || field.cssTarget !== undefined),
      { ...defaultValues(fields), ...settings }
    );
    const variables = writingFields.filter((field) => field.cssVariable !== undefined);
    const targets = writingFields.filter((field) => field.cssTarget !== undefined);
    // A hover value that the field does not have is not written.
    const noHover = fields.filter((field) => !field.hasHover).map(({ key }) => key);
    const whole = new Set(writingFields.filter((field) => WHOLE_VALUE_TYPES.includes(field.type)).map(({ key }) => key));

    const chain = (part: StylePart, mode: StyleMode) =>
      VIEWPORTS.slice(0, index + 1).map((viewport) => styleValues(styles, viewport.id, key, part, mode));
    const values = chain("value", "default");
    const darkValues = chain("value", "dark");
    const hoverValues = chain("hoverValue", "default").map((layer) => omitted(layer, noHover));
    const darkHoverValues = chain("hoverValue", "dark").map((layer) => omitted(layer, noHover));
    const wider = values.slice(0, index);
    const widerDark = darkValues.slice(0, index);
    const widerHover = hoverValues.slice(0, index);
    const widerDarkHover = darkHoverValues.slice(0, index);
    const resolved: SettingsValues = Object.assign({}, ...values);
    const widerResolved: SettingsValues = Object.assign({}, ...wider);
    const shown = shownKeys(resolved);
    const widerShown = index === 0 ? shown : shownKeys(widerResolved);
    // A field that a condition shows only from this viewport, or whose read
    // key this viewport sets, writes its resolved value. A field that a
    // condition hides from this viewport resets what the wider rules wrote.
    const rewritten = [...shown].filter(
      (field) => !widerShown.has(field) || READS[field]?.some((read) => Object.hasOwn(values[index], read))
    );
    const hidden = [...widerShown].filter((field) => !shown.has(field));
    const hiddenWith = (layers: SettingsValues[]) =>
      hidden.filter((field) => layers.some((layer) => Object.hasOwn(layer, field)));

    const normalValues = { ...values[index], ...picked(mergeLayers(values), rewritten) };
    const normalRule = rule(`.${own}`, [
      ...resets(hidden, wider, widerResolved),
      ...declarationsOf(written(normalValues, wider), resolved, shown),
      ...variableDeclarations(
        variables,
        written(values[index], wider, whole),
        written(hoverValues[index], [...values, ...widerHover], whole)
      ),
    ]);
    if (normalRule) normal.push(normalRule);
    normal.push(...targetRules(targets, written(values[index], wider, whole), (target) => `.${own} ${target}`));

    const lightOver = overridden(values[index], darkValues[index], widerDark);
    const hoverLightOver = overridden(hoverValues[index], darkHoverValues[index], widerDarkHover);

    const darkOwn = { ...lightOver, ...darkValues[index], ...picked(mergeLayers(darkValues), rewritten) };
    const darkDeclarations = [
      ...resets(hiddenWith(widerDark), [...wider, ...widerDark], widerResolved),
      ...declarationsOf(written(darkOwn, [...values, ...widerDark]), resolved, shown),
      ...variableDeclarations(
        variables,
        written({ ...lightOver, ...darkValues[index] }, [...values, ...widerDark], whole),
        written(
          { ...hoverLightOver, ...darkHoverValues[index] },
          [...values, ...darkValues, ...hoverValues, ...widerDarkHover],
          whole
        )
      ),
    ];
    const darkRule = rule(darkClass(own), darkDeclarations);
    const darkSystemRule = rule(DARK_SYSTEM(own), darkDeclarations);
    if (darkRule) dark.push(darkRule);
    if (darkSystemRule) darkSystem.push(darkSystemRule);
    const darkTargetValues = written({ ...lightOver, ...darkValues[index] }, [...values, ...widerDark], whole);
    dark.push(...targetRules(targets, darkTargetValues, (target) => `${darkClass(own)} ${target}`));
    darkSystem.push(...targetRules(targets, darkTargetValues, (target) => `${DARK_SYSTEM(own)} ${target}`));

    const hoverOwn = { ...hoverValues[index], ...picked(mergeLayers(hoverValues), rewritten) };
    const hoverDeclarations = [
      ...resets(hiddenWith(widerHover), [...wider, ...widerHover], widerResolved),
      ...declarationsOf(written(hoverOwn, [...values, ...widerHover]), resolved, shown),
    ];
    const hoverRule = rule(hoverSelector.element(`.${own}`), hoverDeclarations);
    if (hoverRule) hover.push(hoverRule);
    const hoverTargetValues = written(hoverValues[index], [...values, ...widerHover], whole);
    hover.push(...targetRules(targets, hoverTargetValues, (target) => hoverSelector.target(`.${own}`, target)));

    const darkHoverOwn = {
      ...hoverLightOver,
      ...darkHoverValues[index],
      ...picked(mergeLayers(darkHoverValues), rewritten),
    };
    const darkHoverDeclarations = [
      ...resets(hiddenWith(widerDarkHover), [...wider, ...widerDark, ...widerHover, ...widerDarkHover], widerResolved),
      ...declarationsOf(
        written(darkHoverOwn, [...values, ...darkValues, ...hoverValues, ...widerDarkHover]),
        resolved,
        shown
      ),
    ];
    const darkHoverRule = rule(hoverSelector.element(darkClass(own)), darkHoverDeclarations);
    const darkHoverSystemRule = rule(hoverSelector.element(DARK_SYSTEM(own)), darkHoverDeclarations);
    if (darkHoverRule) darkHover.push(darkHoverRule);
    if (darkHoverSystemRule) darkHoverSystem.push(darkHoverSystemRule);
    const darkHoverTargetValues = written(
      { ...hoverLightOver, ...darkHoverValues[index] },
      [...values, ...darkValues, ...hoverValues, ...widerDarkHover],
      whole
    );
    darkHover.push(
      ...targetRules(targets, darkHoverTargetValues, (target) => hoverSelector.target(darkClass(own), target))
    );
    darkHoverSystem.push(
      ...targetRules(targets, darkHoverTargetValues, (target) => hoverSelector.target(DARK_SYSTEM(own), target))
    );
  }
  return [
    ...normal,
    ...dark,
    ...block(PREFERS_DARK, darkSystem),
    ...hover,
    ...darkHover,
    ...block(PREFERS_DARK, darkHoverSystem),
  ];
}

// A quoted string is kept, so `this` in an attribute value stays text.
const THIS_IN_SELECTOR = new RegExp(`("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*')|${THIS_KEYWORD}`, "g");

// The author's own CSS, after the node rules so it wins a tie. `this` in a
// selector becomes the node class. CSS that scanCss refuses, such as a
// selector that does not begin with `this`, is dropped.
function nodeCustomCss(own: string, raw: unknown, rewrites: CustomRewrites): string | undefined {
  if (typeof raw !== "string" || raw.trim() === "") return undefined;

  const field = styleField("customCss");
  const { css, problem } = scanCss(raw, {
    ...rewrites,
    scopeKeyword: field?.type === "css" ? field.scopeKeyword : undefined,
    selector: (prelude) =>
      prelude.replace(THIS_IN_SELECTOR, (match, quoted: string | undefined) => quoted ?? `.${own}`),
  });
  return problem ? undefined : css.trim();
}

type CustomRewrites = Pick<ScanCssOptions, "atRule" | "value">;

function customRules(styles: StyleMap, nodes: StyledNode[], rewrites: CustomRewrites = {}): string[] {
  return nodes.flatMap(({ key }) => {
    const own = nodeClass(key);
    const custom = own && nodeCustomCss(own, styles.nodes?.[key]?.customCss, rewrites);
    return custom ? [custom] : [];
  });
}

// The entrance list with the parallax after it, so both run on one element. The parallax name is
// none on a viewport without parallax. Firefox refuses an `auto` duration in a list.
function withParallax(declarations: Declarations): Declarations {
  const parallax: Record<string, string> = {
    "animation-name": "var(--np-parallax-name, none)",
    "animation-timing-function": "linear",
    "animation-fill-mode": "both",
    "animation-duration": "1ms",
    "animation-delay": "0ms",
  };
  return [
    ...declarations.map(([property, value]): [string, string] =>
      parallax[property] ? [property, `${value}, ${parallax[property]}`] : [property, value]
    ),
    ["animation-timeline", "auto, view()"],
  ];
}

// Whether any viewport gives the node a parallax.
function hasParallax(styles: StyleMap, key: string): boolean {
  return VIEWPORTS.some((viewport) => {
    const speed = styleValues(styles, viewport.id, key, "value", "default").backgroundParallax;
    return typeof speed === "number" && speed > 0;
  });
}

// The entrance animation of a node. A scroll animation waits paused until
// EntranceObserver plays it at the offset that --np-entrance-offset holds.
function entranceAnimation(values: Record<string, unknown>, parallax = false): Declarations {
  const { animationName: name, animationPlay: play, animationTimingFunction: timing = "ease-out" } = values;
  const { animationDuration: duration = 600, animationDelay: delay = 0, animationOffset: offset = 15 } = values;
  if (typeof name !== "string" || !ENTRANCE_ANIMATIONS.includes(name as never)) return [];
  if (!TRANSITION_TIMINGS.includes(timing as never)) return [];
  if (!inRange(duration, MS) || !inRange(delay, MS) || !inRange(offset, { min: 0, max: 100 })) return [];

  const declarations: Declarations = [
    ["animation-name", `np-${name}`],
    ["animation-timing-function", String(timing)],
    ["animation-fill-mode", "backwards"],
    ["animation-duration", `${duration}ms`],
    ["animation-delay", `${delay}ms`],
  ];
  if (play !== "scroll") return parallax ? withParallax(declarations) : declarations;
  const paused: Declarations = [
    ...declarations,
    ["animation-play-state", parallax ? "paused, running" : "paused"],
    ["--np-entrance-offset", String(offset)],
  ];
  return parallax ? withParallax(paused) : paused;
}

// The entrance rule of each node that has one, by node class.
export function entranceRuleByClass(styles: StyleMap, nodes: StyledNode[]): Map<string, string> {
  const rules = new Map<string, string>();
  for (const { key } of nodes) {
    const own = nodeClass(key);
    const css = own && rule(`.${own}`, entranceAnimation(styles.nodes?.[key] ?? {}, hasParallax(styles, key)));
    if (own && css) rules.set(own, css);
  }
  return rules;
}

function entranceRules(styles: StyleMap, nodes: StyledNode[]): string[] {
  return [...entranceRuleByClass(styles, nodes).values()];
}

// The classes of the nodes that "Hide on" hides on the viewport.
function hiddenClasses(styles: StyleMap, nodes: StyledNode[], viewport: Viewport): string[] {
  return nodes.flatMap(({ key }) => {
    const own = nodeClass(key);
    const hideOn = styles.nodes?.[key]?.hideOn;
    return own && Array.isArray(hideOn) && hideOn.includes(viewport.id) ? [own] : [];
  });
}

// The exact widths of a viewport, so that "Hide on" does not reach a narrower
// one: from the width after the next narrower viewport up to its own.
function exactRange(index: number): string {
  const max = VIEWPORTS[index].maxWidth;
  const narrower = VIEWPORTS[index + 1]?.maxWidth;
  return [
    narrower === undefined ? undefined : `(min-width: ${narrower + 1}px)`,
    max === undefined ? undefined : `(max-width: ${max}px)`,
  ]
    .filter(Boolean)
    .join(" and ");
}

// The rules inside one at-rule block, or nothing when there are no rules.
function block(prelude: string, rules: string[]): string[] {
  return rules.length === 0 ? [] : [`${prelude} {\n${rules.join("\n")}\n}`];
}

// The width condition of a viewport's rules. Undefined for Desktop.
function maxWidthQuery(viewport: Viewport): string | undefined {
  return viewport.maxWidth === undefined ? undefined : `(max-width: ${viewport.maxWidth}px)`;
}

// The page's stylesheet, with the rules of each node of `nodes` in order:
// the Desktop rules, then one media query for each narrower viewport, from
// widest to narrowest, then the "Hide on" rules, then the custom CSS. Empty
// when no node has a value.
export function pageCss(styles: StyleMap, nodes: StyledNode[]): string {
  const blocks = VIEWPORTS.flatMap((viewport, index) => {
    const rules = viewportRules(styles, nodes, index, PAGE_HOVER);
    const query = maxWidthQuery(viewport);
    return query === undefined ? rules : block(`@media ${query}`, rules);
  });
  const hidden = VIEWPORTS.flatMap((viewport, index) =>
    block(
      `@media ${exactRange(index)}`,
      hiddenClasses(styles, nodes, viewport).map((own) => `.${own} { display: none; }`)
    )
  );
  return [...blocks, ...entranceRules(styles, nodes), ...hidden, ...customRules(styles, nodes)].join("\n");
}

// The canvas keeps a hidden element visible and selectable, faded and striped.
const HIDDEN_PREVIEW =
  "opacity: 0.4 !important; background-image: repeating-linear-gradient(-45deg, rgb(100 116 139 / 0.35) 0 6px, transparent 6px 12px) !important;";

// The canvas CSS of the viewport at `index`, in container queries that read the
// canvas width. A hover rule also applies to the element that the hover mode shows.
export function builderCss(styles: StyleMap, nodes: StyledNode[], index: number): string {
  const viewport = VIEWPORTS[index];
  // A viewport unit reads the canvas, so a short device screen gives a short 100vh.
  const rules = viewportRules(styles, nodes, index, CANVAS_HOVER, CANVAS_DARK_CLASS).map(canvasUnits);
  const query = maxWidthQuery(viewport);
  const hidden = hiddenClasses(styles, nodes, viewport).map((own) => `.${own} { ${HIDDEN_PREVIEW} }`);
  return canvasScoped(
    [
      ...(query === undefined ? rules : block(`@container ${query}`, rules)),
      ...block(`@container ${exactRange(index)}`, hidden),
    ].join("\n")
  );
}

// The entrance animations and the author's own CSS of each node, for the
// canvas: the CSS width queries and viewport units read the canvas.
export function builderCustomCss(styles: StyleMap, nodes: StyledNode[]): string {
  const custom = customRules(styles, nodes, { atRule: canvasAtRule, value: canvasUnits });
  return canvasScoped([...entranceRules(styles, nodes), ...custom].join("\n"));
}
