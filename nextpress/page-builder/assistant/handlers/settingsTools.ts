import { validateControlValue, TYPOGRAPHY_UNITS } from "NextPress/components/input-controls/validators";
import { isRecord } from "NextPress/helpers/isRecord";
import { type Slot } from "NextPress/documents/styleMap";
import { coerceRichText, richTextToHtml, sanitizeRichText } from "NextPress/components/input-controls/richtext";
import { defaultValues, evaluateCondition } from "NextPress/page-builder/element-settings/settings";
import {
  TYPOGRAPHY_PARTS,
  type ConditionGroup,
  type ElementSettingField,
  type SettingOption,
  type SettingsValues,
} from "NextPress/page-builder/element-settings/settingsTypes";
import {
  attributeSettings,
  hostField,
  hostStyleSettings,
  withHostSettings,
} from "NextPress/page-builder/element-settings/styleSettings";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { pickManyMedia, pickMedia } from "NextPress/media/actions";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import { DESKTOP, VIEWPORT_IDS } from "NextPress/page-builder/viewports";
import { conditionExpression, notHidden, valueFormat } from "./describeField";
import { blockedNode, fail, nameOf, nodeOf, shortName, unknownAlias, type Outcome, type ToolArgs, type ToolContext } from "./toolContext";

const unitParts = ["fontSize", "letterSpacing", "wordSpacing", "textDecorationThickness", "textUnderlineOffset"];
const typographyKeys = new Set<string>([...TYPOGRAPHY_PARTS, ...unitParts.map((part) => `${part}Unit`)]);

// The values of a style entry, with the suffix of each part and mode.
function suffixed(key: string, entry: { value?: { default?: unknown; dark?: unknown }; hoverValue?: { default?: unknown; dark?: unknown } }) {
  const parts: [string, unknown][] = [
    [key, entry.value?.default],
    [`${key}:dark`, entry.value?.dark],
    [`${key}:hover`, entry.hoverValue?.default],
    [`${key}:darkHover`, entry.hoverValue?.dark],
  ];
  return parts.filter(([, value]) => value !== undefined);
}

const mediaIdOf = (value: unknown) => (isRecord(value) && typeof value.mediaId === "number" ? value.mediaId : undefined);

// A rich text value shows as HTML, and a file as its media alias, the forms the model writes them in.
function shown(context: ToolContext, field: ElementSettingField, value: unknown): unknown {
  const aliasOf = (file: unknown) => {
    const mediaId = mediaIdOf(file);
    return mediaId === undefined ? file : context.mediaAliases.of(mediaId);
  };
  if (field.type === "richtext") return richTextToHtml(coerceRichText(value));
  if (field.type === "filepicker") return aliasOf(value);
  if (field.type === "gallery" && Array.isArray(value)) return value.map(aliasOf);
  return value;
}

export function getSettings(context: ToolContext, args: ToolArgs): Outcome {
  const target = nodeOf(context, args.node);
  if (!target) return unknownAlias(args.node);
  const element = context.builder.elementById(target.node.elementId);
  if (!element) return fail(`${nameOf(context, target.key)} has no element type.`);

  const { styles } = context.builder;
  const content: Record<string, unknown> = {};
  for (const field of notHidden(element.settings)) {
    const value = target.node.settings[field.key];
    if (value !== undefined) content[field.key] = shown(context, field, value);
  }

  const viewportValues = (fields: ElementSettingField[], viewport: string) =>
    Object.fromEntries(
      fields.flatMap((field) =>
        suffixed(field.key, styles.viewports?.[viewport]?.[target.key]?.[field.key] ?? {}).map(
          ([name, value]): [string, unknown] => [name, shown(context, field, value)]
        )
      )
    );

  const style: Record<string, unknown> = {};
  const advanced: Record<string, unknown> = {};
  const hostFields = hostStyleSettings.filter((field) => field.perViewport);
  for (const viewport of VIEWPORT_IDS) {
    const own = viewportValues(element.styleSettings, viewport);
    if (Object.keys(own).length > 0) style[viewport] = own;
    const host = viewportValues(hostFields, viewport);
    if (Object.keys(host).length > 0) advanced[viewport] = host;
  }

  const all: Record<string, unknown> = {};
  for (const field of hostStyleSettings.filter((field) => field.ignoreViewport)) {
    const value = styles.nodes?.[target.key]?.[field.key];
    if (value !== undefined) all[field.key] = shown(context, field, value);
  }
  for (const field of attributeSettings) {
    const value = target.node.settings[field.key];
    if (value !== undefined) all[field.key] = value;
  }
  if (Object.keys(all).length > 0) advanced.all = all;

  return { ok: true, lines: [], result: { content, style, advanced } };
}

const SUFFIXES = ["hover", "dark", "darkHover"];

// What the field stores now in the slot, where set_settings writes.
function storedValue(context: ToolContext, key: string, field: ElementSettingField, viewport: string, slot: Slot): unknown {
  const { styles } = context.builder;
  if (field.ignoreViewport) return styles.nodes?.[key]?.[field.key];
  if (field.perViewport) return styles.viewports?.[viewport]?.[key]?.[field.key]?.[slot.part]?.[slot.mode];
  return context.builder.nodeByKey(key)?.settings[field.key];
}

// The part and mode that a suffix names. A suffix that the field does not have is an error, so a
// hover or dark value never replaces the normal one.
function slotOf(name: string, field: ElementSettingField, suffix: string | undefined): Slot | { error: string } {
  const wantsHover = suffix === "hover" || suffix === "darkHover";
  const wantsDark = suffix === "dark" || suffix === "darkHover";
  const hover = wantsHover && field.perViewport === true && field.hasHover === true;
  const dark = wantsDark && field.perViewport === true && field.supportsDarkmode === true;
  const missing = wantsDark && !dark ? "dark" : wantsHover && !hover ? "hover" : undefined;
  if (missing) return { error: `${name} has no ${missing} value, so ${name}:${suffix} is not set.` };
  return { part: hover ? "hoverValue" : "value", mode: dark ? "dark" : "default" };
}

// A plain object merges into the stored one, and null on a part removes it. Any
// other value, an array too, replaces the stored value.
function merged(current: unknown, incoming: unknown): unknown {
  if (incoming === null) return undefined;
  if (!isRecord(incoming)) return incoming;
  const result = isRecord(current) ? { ...current } : {};
  for (const [part, value] of Object.entries(incoming)) {
    if (value === null) delete result[part];
    else result[part] = value;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function typographyProblem(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  for (const [part, partValue] of Object.entries(value)) {
    if (!typographyKeys.has(part)) {
      return `${part} is not a typography part. The parts are: ${TYPOGRAPHY_PARTS.join(", ")}. A part with a unit also has a key such as fontSizeUnit. Write the parts flat, for example { "fontSize": 24, "fontSizeUnit": "px", "color": "#111" }.`;
    }
    if (unitParts.includes(part) && typeof partValue === "string") {
      return `${part} is a number. Set the unit in ${part}Unit (${TYPOGRAPHY_UNITS.join(", ")}).`;
    }
  }
  return undefined;
}

const DIMENSIONS_PARTS = new Set(["top", "right", "bottom", "left", "unit"]);

// The validator skips a part that is not a side, so a value such as { "all": 80 } would apply with no change.
function dimensionsProblem(key: string, field: ElementSettingField, incoming: unknown): string | undefined {
  if (!isRecord(incoming)) return undefined;
  const part = Object.keys(incoming).find((name) => !DIMENSIONS_PARTS.has(name));
  return part === undefined ? undefined : `${part} is not a part of ${key}. Use ${valueFormat(field)}`;
}

// The form of a length, { "size": 20, "unit": "px" }, sets all four sides to the size.
function allSides(incoming: unknown): unknown {
  if (!isRecord(incoming) || !("size" in incoming)) return incoming;
  if (Object.keys(incoming).some((name) => name !== "size" && name !== "unit")) return incoming;
  const { size, unit } = incoming;
  return { top: size, right: size, bottom: size, left: size, ...(unit !== undefined && { unit }) };
}

const CSS_LENGTH = /^\s*(-?\d*\.?\d+)\s*([a-z]+|%)\s*$/i;

// A CSS length such as "24px", in the form of a length: { "size": 24, "unit": "px" }.
function cssLength(given: unknown): { size: number; unit: string } | undefined {
  const match = typeof given === "string" ? CSS_LENGTH.exec(given) : null;
  return match ? { size: Number(match[1]), unit: match[2].toLowerCase() } : undefined;
}

type Prepared = { value: unknown } | { error: string };

function prepare(key: string, field: ElementSettingField, current: unknown, given: unknown): Prepared {
  if (field.type === "hidden") return { error: `${key} cannot be set.` };
  const asLength = field.type === "length" || field.type === "dimensions" ? (cssLength(given) ?? given) : given;
  const incoming = field.type === "dimensions" ? allSides(asLength) : asLength;
  const sideProblem = field.type === "dimensions" ? dimensionsProblem(key, field, incoming) : undefined;
  if (sideProblem) return { error: sideProblem };

  let value = merged(current, incoming);
  if (field.type === "richtext" && value !== undefined) {
    if (typeof value !== "string") return { error: `${key} takes HTML as a string.` };
    value = coerceRichText(sanitizeRichText(value));
  }

  const partProblem = field.type === "typography" ? typographyProblem(value) : undefined;
  if (partProblem) return { error: partProblem };
  const problem = value === undefined ? undefined : validateControlValue(field, value);
  if (!problem) return { value };
  const format = valueFormat(field as { type: string; units?: readonly string[]; allowAuto?: boolean });
  // Options from a loader source are left out: describe_element loads and lists them.
  const options = (field as { options?: unknown }).options;
  const choices = Array.isArray(options) ? ` The options are: ${options.map((option: SettingOption) => option.value).join(", ")}.` : "";
  return { error: `${key}: ${problem}.${format ? ` Use ${format}` : ""}${choices}` };
}

// A media alias, or a list of them for a gallery, becomes the stored picked media. The files
// come from the media actions, so a replaced file keeps none of the old one.
async function mediaValue(
  context: ToolContext,
  key: string,
  field: ElementSettingField,
  incoming: unknown
): Promise<Prepared> {
  const gallery = field.type === "gallery";
  const aliases = gallery ? incoming : [incoming];
  if (!Array.isArray(aliases)) return { error: `${key} takes a list of media aliases.` };

  const ids: number[] = [];
  for (const alias of aliases) {
    const mediaId = context.mediaAliases.keyOf(alias);
    if (mediaId === undefined) {
      const given = typeof alias === "string" ? alias : JSON.stringify(alias);
      return { error: `${key}: Unknown media ${given}. Write a media alias such as m1. Get one from pick_media or get_settings.` };
    }
    ids.push(mediaId);
  }

  const files = gallery
    ? await pickManyMedia(ids)
    : [await pickMedia(ids[0])].filter((file): file is PickedMedia => file !== undefined);
  if (files.length !== ids.length) return { error: `${key}: A file is no longer available.` };

  const allowed = (field as { mediaTypes?: string[] }).mediaTypes ?? [];
  const refused = files.find((file) => allowed.length > 0 && !allowed.includes(file.mimeType));
  if (refused) return { error: `${key} does not take ${refused.mimeType} files. It takes ${allowed.join(", ")}.` };

  const value = gallery ? files : files[0];
  const problem = validateControlValue(field, value);
  return problem ? { error: `${key}: ${problem}` } : { value };
}

const IMPORTANT = /!\s*important/i;

export interface Applied {
  names: string[];
  problems: string[];
  warnings: string[];
}

// The normal values that a condition reads, as the active viewport resolves them.
function conditionValuesOf(context: ToolContext, key: string, fields: ElementSettingField[], viewport: string): SettingsValues {
  return {
    ...defaultValues(fields),
    ...context.builder.nodeByKey(key)?.settings,
    ...context.builder.styles.nodes?.[key],
    ...context.builder.resolvedStylesFor(key, viewport),
  };
}

const listed = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];

// One problem for all unknown keys of a call, with the keys of the type once. A key that starts
// with the name of a field, such as paddingTop, gets that field as a hint.
function unknownKeysProblem(
  context: ToolContext,
  key: string,
  element: SerializedPageElement,
  names: string[],
  fields: ElementSettingField[]
): string {
  const own = notHidden([...element.settings, ...element.styleSettings]).map((entry) => entry.key);
  const subject = names.length === 1 ? `${names[0]} is not a setting` : `${names.join(", ")} are not settings`;
  const keys = own.length > 0 ? `The keys of ${element.label} are: ${own.join(", ")}.` : `${element.label} has no keys of its own.`;

  const meant = new Map<ElementSettingField, string[]>();
  for (const name of names) {
    const near = notHidden(fields)
      .filter((field) => name.startsWith(field.key))
      .sort((a, b) => b.key.length - a.key.length)[0];
    if (near) meant.set(near, [...(meant.get(near) ?? []), name]);
  }
  const hints = Array.from(meant, ([field, wrong]) => {
    const format = valueFormat(field as { type: string; units?: readonly string[]; allowAuto?: boolean });
    return `Did you mean ${field.key} for ${listed(wrong)}?${format ? ` ${field.key} takes ${format}` : ""} `;
  }).join("");

  return `${subject} of ${nameOf(context, key, element.id)}. ${keys} ${hints}The Advanced keys apply to every element: call describe_advanced to read them.`;
}

// Writes the values of one call into a node. A bad key goes into the problems
// and the good ones apply.
async function applySettings(
  context: ToolContext,
  key: string,
  element: SerializedPageElement,
  values: unknown,
  viewport: unknown
): Promise<Applied | { error: string }> {
  if (!isRecord(values)) return { error: "values must be an object of setting keys." };
  const viewportId = viewport === undefined ? DESKTOP : viewport;
  if (typeof viewportId !== "string" || !VIEWPORT_IDS.includes(viewportId)) {
    return { error: `The viewport must be one of ${VIEWPORT_IDS.join(", ")}, not ${JSON.stringify(viewport)}.` };
  }

  const fields = withHostSettings(element.settings, element.styleSettings);
  const applied: { rawKey: string; name: string; slot: Slot; value: unknown }[] = [];
  const problems: string[] = [];
  const warnings: string[] = [];
  const unknown: string[] = [];
  let unknownAt = 0;

  for (const [rawKey, incoming] of Object.entries(values)) {
    const [name, suffix, ...rest] = rawKey.split(":");
    const field = [...element.settings, ...element.styleSettings].find((entry) => entry.key === name) ?? hostField(name);
    if (!field) {
      if (unknown.length === 0) unknownAt = problems.length;
      unknown.push(name);
      continue;
    }
    if (rest.length > 0 || (suffix !== undefined && !SUFFIXES.includes(suffix))) {
      problems.push(`${rawKey}: the suffix must be one of ${SUFFIXES.map((entry) => `:${entry}`).join(", ")}.`);
      continue;
    }
    const slot = slotOf(name, field, suffix);
    if ("error" in slot) {
      problems.push(slot.error);
      continue;
    }
    const isMedia = (field.type === "filepicker" || field.type === "gallery") && incoming !== null;
    const prepared = isMedia
      ? await mediaValue(context, rawKey, field, incoming)
      : prepare(rawKey, field, storedValue(context, key, field, viewportId, slot), incoming);
    if ("error" in prepared) {
      problems.push(prepared.error);
      continue;
    }
    if (name === "customCss" && typeof prepared.value === "string" && IMPORTANT.test(prepared.value)) {
      warnings.push("customCss holds !important. The author does not want it: write the rule without it.");
    }
    applied.push({ rawKey, name, slot, value: prepared.value });
  }
  if (unknown.length > 0) problems.splice(unknownAt, 0, unknownKeysProblem(context, key, element, unknown, fields));
  if (applied.length === 0) return { names: [], problems, warnings };

  const before = { tree: context.builder.tree, styles: context.builder.styles };
  const valuesBefore = conditionValuesOf(context, key, fields, viewportId);
  const entries = applied.map(({ name, slot, value }) => ({ settingKey: name, slot, value }));
  context.builder.setSettingsAt(key, viewportId, entries);
  context.expect(() => context.builder.tree !== before.tree || context.builder.styles !== before.styles);

  // The conditions read the normal values after every key of the call has applied.
  const conditionValues = conditionValuesOf(context, key, fields, viewportId);
  for (const { name, slot, value } of applied) {
    if (slot.part !== "value" || slot.mode !== "default") continue;
    if (value === undefined) delete conditionValues[name];
    else conditionValues[name] = value;
  }
  for (const name of new Set(applied.map((entry) => entry.name))) {
    const condition = (fields.find((field) => field.key === name) as { condition?: ConditionGroup } | undefined)?.condition;
    if (condition && !evaluateCondition(condition, conditionValues)) {
      warnings.push(`${name} shows only when ${conditionExpression(condition)}.`);
    }
  }

  // A field that had a value and shows no more is a change that the author may did not ask for.
  const changed = new Set(applied.map((entry) => entry.name));
  for (const field of fields) {
    const condition = (field as { condition?: ConditionGroup }).condition;
    if (!condition || changed.has(field.key)) continue;
    const shownBefore = evaluateCondition(condition, valuesBefore);
    const shownNow = evaluateCondition(condition, conditionValues);
    const isSet = storedValue(context, key, field, viewportId, { part: "value", mode: "default" }) !== undefined;
    if (shownBefore && !shownNow && isSet) {
      warnings.push(`This change hides ${field.key}, which is set. ${field.key} shows only when ${conditionExpression(condition)}.`);
    }
  }

  return { names: applied.map((entry) => entry.rawKey), problems, warnings };
}

const SUFFIX_TEXT: Record<string, string> = { hover: "hover", dark: "dark", darkHover: "dark hover" };

// The label of the input that the panel shows for a key, with its mode when the key has a suffix.
function inputLabel(element: SerializedPageElement, rawKey: string): string {
  const [key, suffix] = rawKey.split(":");
  const field = withHostSettings(element.settings, element.styleSettings).find((entry) => entry.key === key);
  const label = field?.label ?? key;
  return suffix && SUFFIX_TEXT[suffix] ? `${label} (${SUFFIX_TEXT[suffix]})` : label;
}

export async function setSettings(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  const target = nodeOf(context, args.node);
  if (!target) return unknownAlias(args.node);
  if (context.builder.isBlocked(target.key)) return fail(blockedNode(context, target.key));
  const element = context.builder.elementById(target.node.elementId);
  if (!element) return fail(`${nameOf(context, target.key)} has no element type.`);

  const done = await applySettings(context, target.key, element, args.values, args.viewport);
  if ("error" in done) return fail(done.error);
  if (done.names.length === 0) return fail(done.problems.join(" ") || "values is empty.");

  // A content setting, or one value for all viewports, has no viewport to show.
  const firstKey = done.names[0]?.split(":")[0];
  const viewportBound =
    !element.settings.some((field) => field.key === firstKey) && hostField(firstKey ?? "")?.ignoreViewport !== true;

  return {
    ok: true,
    lines: [
      {
        text: `Set ${done.names.map((name) => inputLabel(element, name)).join(", ")} on ${shortName(context, target.key)}`,
        node: target.key,
        setting: firstKey,
        viewport: viewportBound ? (typeof args.viewport === "string" ? args.viewport : DESKTOP) : undefined,
      },
    ],
    problems: done.problems.length > 0 ? done.problems : undefined,
    warnings: done.warnings.length > 0 ? done.warnings : undefined,
  };
}

// Sets the settings of a node that add_element just placed, on desktop unless a viewport is given.
// Nothing here stops the add: every error and warning is for the node.
export async function settingsOfNewNode(
  context: ToolContext,
  key: string,
  element: SerializedPageElement,
  settings: unknown,
  viewport?: string
): Promise<Applied> {
  const label = nameOf(context, key, element.id);
  const done = await applySettings(context, key, element, settings, viewport);
  if ("error" in done) return { names: [], problems: [`${label}: ${done.error}`], warnings: [] };
  return {
    names: done.names,
    problems: done.problems.map((text) => `${label}: ${text}`),
    warnings: done.warnings.map((text) => `${label}: ${text}`),
  };
}
