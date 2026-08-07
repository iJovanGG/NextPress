import type { ContentField, StyleField } from "NextPress/page-builder/element-settings/settingsTypes";
import { pictureLinkSettings } from "./code";

export const iconSettings: ContentField[] = [
  { key: "icon", type: "icon", label: "Icon" },
  ...pictureLinkSettings,
];

export const iconStyleSettings: StyleField[] = [
  {
    key: "align",
    type: "select",
    label: "Alignment",
    cssVariable: "--np-icon-align",
    options: [
      { value: "start", label: "Start" },
      { value: "center", label: "Center" },
      { value: "end", label: "End" },
    ],
  },
];
