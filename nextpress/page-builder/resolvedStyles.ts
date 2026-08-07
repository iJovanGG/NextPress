import { isRecord } from "NextPress/helpers/isRecord";
import { styleValues, type StyleMap, type StyleMode, type StylePart } from "NextPress/documents/styleMap";
import type { SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";
import { hostStyleSettings } from "NextPress/page-builder/element-settings/styleSettings";
import { VIEWPORTS, viewportIndex, type Viewport } from "./viewports";

export function widerViewport(id: string): Viewport | undefined {
  const index = viewportIndex(id);
  return index > 0 ? VIEWPORTS[index - 1] : undefined;
}

// A picked file is replaced whole; any other object value is merged part by
// part, as the CSS of each part cascades on its own.
const REPLACED_WHOLE = new Set(
  hostStyleSettings.filter((field) => field.type === "filepicker").map((field) => field.key)
);

// Each layer over the ones before it.
export function mergeLayers(layers: SettingsValues[]): SettingsValues {
  const merged: SettingsValues = {};
  for (const layer of layers) {
    for (const [key, value] of Object.entries(layer)) {
      const before = merged[key];
      merged[key] =
        isRecord(before) && isRecord(value) && !REPLACED_WHOLE.has(key) ? { ...before, ...value } : value;
    }
  }
  return merged;
}

// The values of one node on a viewport: Desktop first, then each narrower
// viewport down to `id` over it, as the CSS cascade applies them.
export function resolvedStyles(
  map: StyleMap,
  nodeKey: string,
  id: string,
  part: StylePart,
  mode: StyleMode
): SettingsValues {
  return mergeLayers(
    VIEWPORTS.slice(0, viewportIndex(id) + 1).map((viewport) => styleValues(map, viewport.id, nodeKey, part, mode))
  );
}
