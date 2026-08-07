import { isRecord } from "NextPress/helpers/isRecord";
import type { SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";

// The Style and Advanced tab values of a page, kept out of `content`. Only the save and the
// builder read it; the public page loads the CSS file made from it.

// `default` is the light value.
export interface StyleParts {
  default?: unknown;
  dark?: unknown;
}

export interface StyleEntry {
  value?: StyleParts;
  hoverValue?: StyleParts;
}

// By setting key.
export type NodeStyles = Record<string, StyleEntry>;

export interface StyleMap {
  // By viewport id, then by node key.
  viewports?: Record<string, Record<string, NodeStyles>>;
  // The values of the fields with one value for all viewports, by node key.
  nodes?: Record<string, SettingsValues>;
}

export type StylePart = keyof StyleEntry;
export type StyleMode = keyof StyleParts;

// Where in a style entry a value goes.
export interface Slot {
  part: StylePart;
  mode: StyleMode;
}

const MODES: StyleMode[] = ["default", "dark"];

// An empty entry, node or viewport is removed, so the column holds only set
// values.
function withoutEmpty<T extends object>(record: Record<string, T>, key: string, next: T) {
  const copy = { ...record };
  if (Object.keys(next).length === 0) delete copy[key];
  else copy[key] = next;
  return copy;
}

// Undefined removes the part.
export function setStylePart(
  map: StyleMap,
  viewport: string,
  nodeKey: string,
  settingKey: string,
  part: StylePart,
  mode: StyleMode,
  value: unknown
): StyleMap {
  const viewports = map.viewports ?? {};
  const nodes = viewports[viewport] ?? {};
  const settings = nodes[nodeKey] ?? {};
  const entry: StyleEntry = { ...settings[settingKey] };
  const parts: StyleParts = { ...entry[part] };
  if (value === undefined) delete parts[mode];
  else parts[mode] = value;
  if (Object.keys(parts).length === 0) delete entry[part];
  else entry[part] = parts;

  const nextNodes = withoutEmpty(nodes, nodeKey, withoutEmpty(settings, settingKey, entry));
  return { ...map, viewports: withoutEmpty(viewports, viewport, nextNodes) };
}

// Undefined removes the value.
export function setNodeStyle(
  map: StyleMap,
  nodeKey: string,
  settingKey: string,
  value: unknown
): StyleMap {
  const nodes = map.nodes ?? {};
  const settings: SettingsValues = { ...nodes[nodeKey] };
  if (value === undefined) delete settings[settingKey];
  else settings[settingKey] = value;

  return { ...map, nodes: withoutEmpty(nodes, nodeKey, settings) };
}

// The values of one part and mode on one viewport, by setting key.
export function styleValues(
  map: StyleMap,
  viewport: string,
  nodeKey: string,
  part: StylePart,
  mode: StyleMode
): SettingsValues {
  const settings = map.viewports?.[viewport]?.[nodeKey] ?? {};
  const values: SettingsValues = {};
  for (const [key, entry] of Object.entries(settings)) {
    const held = entry?.[part]?.[mode];
    if (held !== undefined) values[key] = held;
  }
  return values;
}

function filterKeys<T>(record: Record<string, T> | undefined, keep: (key: string) => boolean) {
  return Object.fromEntries(Object.entries(record ?? {}).filter(([key]) => keep(key)));
}

// The non-empty results of `clean` for each entry that `keep` accepts.
function cleanRecord<T extends object>(
  raw: unknown,
  keep: (key: string) => boolean,
  clean: (value: unknown, key: string) => T | undefined
): Record<string, T> {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([key, value]) => {
      const next = keep(key) ? clean(value, key) : undefined;
      return next && Object.keys(next).length > 0 ? [[key, next]] : [];
    })
  );
}

// The default mode, and the dark mode when the field supports it.
function cleanParts(raw: unknown, hasDark: boolean): StyleParts | undefined {
  if (!isRecord(raw)) return undefined;
  const parts: StyleParts = {};
  for (const mode of MODES) {
    if (raw[mode] !== undefined && (mode === "default" || hasDark)) parts[mode] = raw[mode];
  }
  return Object.keys(parts).length > 0 ? parts : undefined;
}

function cleanEntry(raw: unknown, hasHover: boolean, hasDark: boolean): StyleEntry | undefined {
  if (!isRecord(raw)) return undefined;
  const entry: StyleEntry = {};
  const value = cleanParts(raw.value, hasDark);
  const hoverValue = hasHover ? cleanParts(raw.hoverValue, hasDark) : undefined;
  if (value) entry.value = value;
  if (hoverValue) entry.hoverValue = hoverValue;
  return entry;
}

export interface StyleMapRules {
  // The element id of each node, by node key.
  nodeElements: Map<string, string>;
  viewportIds: readonly string[];
  // A setting key in `viewports`.
  isViewportKey: (key: string, elementId: string) => boolean;
  // A setting key in `nodes`.
  isNodeKey: (key: string, elementId: string) => boolean;
  // A setting key in `viewports` that keeps its hover value.
  isHoverKey: (key: string, elementId: string) => boolean;
  // A setting key in `viewports` that keeps its dark values.
  isDarkKey: (key: string, elementId: string) => boolean;
}

// A map from the client with only what the rules accept; a part with the
// wrong shape is dropped. The CSS generator checks each value.
export function cleanStyleMap(raw: unknown, rules: StyleMapRules): StyleMap {
  const map = isRecord(raw) ? raw : {};
  const isNode = (key: string) => rules.nodeElements.has(key);
  const elementOf = (nodeKey: string) => rules.nodeElements.get(nodeKey)!;

  const viewports = cleanRecord(
    map.viewports,
    (id) => rules.viewportIds.includes(id),
    (nodes) =>
      cleanRecord(nodes, isNode, (settings, nodeKey) =>
        cleanRecord(
          settings,
          (key) => rules.isViewportKey(key, elementOf(nodeKey)),
          (entry, key) =>
            cleanEntry(entry, rules.isHoverKey(key, elementOf(nodeKey)), rules.isDarkKey(key, elementOf(nodeKey)))
        )
      )
  );
  const nodes = cleanRecord(map.nodes, isNode, (settings, nodeKey) =>
    isRecord(settings)
      ? Object.fromEntries(
        Object.entries(settings).filter(
          ([key, value]) => rules.isNodeKey(key, elementOf(nodeKey)) && value !== undefined
        )
      )
      : undefined
  );
  return { viewports, nodes };
}

// The viewports with only the nodes that `keep` accepts. A viewport with none left is dropped.
function filterViewports(map: StyleMap, keep: (nodeKey: string) => boolean) {
  const viewports: Record<string, Record<string, NodeStyles>> = {};
  for (const [id, nodes] of Object.entries(map.viewports ?? {})) {
    const kept = filterKeys(nodes, keep);
    if (Object.keys(kept).length > 0) viewports[id] = kept;
  }
  return viewports;
}

export function removeStyles(map: StyleMap, nodeKeys: Set<string>): StyleMap {
  const isKept = (key: string) => !nodeKeys.has(key);
  return { viewports: filterViewports(map, isKept), nodes: filterKeys(map.nodes, isKept) };
}

// The entries of one node: by viewport id, and the values for all viewports.
export interface NodeStyleSet {
  viewports: Record<string, NodeStyles>;
  nodes: SettingsValues;
}

export function nodeStyleSet(map: StyleMap, nodeKey: string): NodeStyleSet {
  const viewports: Record<string, NodeStyles> = {};
  for (const [id, nodes] of Object.entries(map.viewports ?? {})) {
    if (nodes[nodeKey]) viewports[id] = structuredClone(nodes[nodeKey]);
  }
  return { viewports, nodes: structuredClone(map.nodes?.[nodeKey] ?? {}) };
}

// The entries of `own` for other keys, plus the entries of `source` for the setting keys.
function swapEntries<T>(own: Record<string, T> | undefined, source: Record<string, T> | undefined, settingKeys: Set<string>) {
  const kept = filterKeys(own, (key) => !settingKeys.has(key));
  const added = structuredClone(filterKeys(source, (key) => settingKeys.has(key)));
  return { ...kept, ...added };
}

// For the setting keys, the node gets the entries of `source` and loses its own.
// Its entries for any other key stay.
export function replaceNodeStyles(map: StyleMap, nodeKey: string, settingKeys: Set<string>, source: NodeStyleSet): StyleMap {
  let viewports = { ...map.viewports };
  const viewportIds = new Set([...Object.keys(viewports), ...Object.keys(source.viewports)]);
  for (const id of viewportIds) {
    const nodeStyles = swapEntries(viewports[id]?.[nodeKey], source.viewports[id], settingKeys);
    const nodes = withoutEmpty(viewports[id] ?? {}, nodeKey, nodeStyles);
    viewports = withoutEmpty(viewports, id, nodes);
  }
  const values = swapEntries(map.nodes?.[nodeKey], source.nodes, settingKeys);
  return { ...map, viewports, nodes: withoutEmpty(map.nodes ?? {}, nodeKey, values) };
}

export function stylesOf(map: StyleMap, nodeKeys: Set<string>): StyleMap {
  const isKept = (key: string) => nodeKeys.has(key);
  return { viewports: filterViewports(map, isKept), nodes: filterKeys(map.nodes, isKept) };
}

// Adds the entries that `source` holds for the original nodes to `map`, under
// the keys of their copies.
export function pasteStyles(map: StyleMap, source: StyleMap, copies: Map<string, string>): StyleMap {
  const added = new Set(copies.values());
  const copied = copyStyles(source, copies);
  const viewports = { ...map.viewports };
  for (const [id, nodes] of Object.entries(copied.viewports ?? {})) {
    const entries = filterKeys(nodes, (key) => added.has(key));
    if (Object.keys(entries).length > 0) viewports[id] = { ...viewports[id], ...entries };
  }
  return { ...map, viewports, nodes: { ...map.nodes, ...filterKeys(copied.nodes, (key) => added.has(key)) } };
}

// Each copy gets the values of its original, on every viewport.
export function copyStyles(map: StyleMap, copies: Map<string, string>): StyleMap {
  const viewports = Object.fromEntries(
    Object.entries(map.viewports ?? {}).map(([id, nodes]) => {
      const next = { ...nodes };
      for (const [from, to] of copies) if (nodes[from]) next[to] = structuredClone(nodes[from]);
      return [id, next];
    })
  );
  const nodes = { ...map.nodes };
  for (const [from, to] of copies) if (map.nodes?.[from]) nodes[to] = structuredClone(map.nodes[from]);
  return { viewports, nodes };
}
