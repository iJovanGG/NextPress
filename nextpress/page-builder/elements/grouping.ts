import type { ContentField, StyleField } from "NextPress/page-builder/element-settings/settingsTypes";
import type { RichNode } from "./richTextRenderer";
import { LINK, LINK_HINT } from "./container";
import { oneOf } from "./basic";

export const ACCORDION_TITLE_TAGS = ["h2", "h3", "h4", "h5", "h6", "p", "span"] as const;
export const TAB_ORIENTATIONS = ["horizontal", "vertical"] as const;

const ITEM_FIELDS = [
  { key: "title", type: "text", label: "Title", maxLength: 200 },
  { key: "content", type: "richtext", label: "Content", minHeight: 120, maxLength: 5000 },
] as const;

function sampleItems(): Record<string, unknown>[] {
  return [1, 2, 3].map((number) => ({
    title: `Item ${number}`,
    content: [{ tag: "p", children: [`Content of item ${number}.`] }],
  }));
}

export const pageContentSettings: ContentField[] = [
  {
    key: "name",
    type: "text",
    label: "Region Name",
    placeholder: "main",
    regex: "^[a-z0-9][a-z0-9_-]*$",
    maxLength: 64,
    description:
      "Pages store their content under this name. Renaming it hides the content saved under the old name.",
  },
];

export const accordionSettings: ContentField[] = [
  {
    key: "items",
    type: "repeater",
    label: "Items",
    itemTitle: "{title}",
    fields: [...ITEM_FIELDS],
    default: sampleItems(),
  },
  { key: "oneOpen", type: "boolean", label: "One Open at a Time", default: false },
  { key: "firstOpen", type: "boolean", label: "First Item Open", default: true },
  {
    key: "titleTag",
    type: "select",
    label: "Title Tag",
    default: "h3",
    options: ACCORDION_TITLE_TAGS.map((tag) => ({ value: tag, label: tag })),
  },
  {
    key: "faqSchema",
    type: "boolean",
    label: "FAQ Schema",
    default: false,
    description: "Adds FAQ structured data for search engines. Each title is a question and each body is its answer.",
  },
];

export const tabsSettings: ContentField[] = [
  {
    key: "items",
    type: "repeater",
    label: "Tabs",
    itemTitle: "{title}",
    fields: [...ITEM_FIELDS],
    default: sampleItems(),
  },
  { key: "defaultTab", type: "number", label: "Default Tab", min: 1, max: 100, step: 1, default: 1 },
  {
    key: "orientation",
    type: "select",
    label: "Orientation",
    default: "horizontal",
    options: [
      { value: "horizontal", label: "Horizontal" },
      { value: "vertical", label: "Vertical" },
    ],
  },
];

export interface GroupItem {
  title: string;
  content: RichNode[];
}

// A stored value is not revalidated on read, so anything but a list of objects is no items.
export function groupItems(raw: unknown): GroupItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    .map((item) => ({
      title: typeof item.title === "string" ? item.title : "",
      content: Array.isArray(item.content) ? (item.content as RichNode[]) : [],
    }));
}

export function accordionTitleTag(raw: unknown) {
  return oneOf(ACCORDION_TITLE_TAGS, raw, "h3");
}

export function tabsOrientation(raw: unknown) {
  return oneOf(TAB_ORIENTATIONS, raw, "horizontal");
}

// The zero-based index of the default tab. A number out of range selects the first tab.
export function defaultTabIndex(raw: unknown, count: number): number {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= count ? raw - 1 : 0;
}

export const accordionStyleSettings: StyleField[] = [
  {
    key: "itemBackground",
    type: "color",
    label: "Item Background",
    cssVariable: "--np-accordion-item-background",
    supportsDarkmode: true,
  },
];
