import type {
  ContentField,
  SettingCondition,
  SettingSections,
  SettingsValues,
  StyleField,
} from "NextPress/page-builder/element-settings/settingsTypes";

export const CONTAINER_TAGS = ["div", "section", "header", "footer", "main", "article", "aside", "nav", "a"] as const;

export type ContainerTag = (typeof CONTAINER_TAGS)[number];

export const LINK = "^(https?://|/|#|mailto:|tel:)";
export const LINK_HINT = "Starts with http://, https://, /, #, mailto: or tel:.";

const FLEXBOX: SettingCondition = { terms: [{ name: "layout", value: "flex" }] };
const GRID: SettingCondition = { terms: [{ name: "layout", value: "grid" }] };
// A link makes the container an a tag, or makes a card a link.
const LINKABLE: SettingCondition = {
  relation: "or",
  terms: [
    { name: "htmlTag", value: "a" },
    { name: "card", value: true },
  ],
};
const GAP = { type: "length", min: 0, max: 1000 } as const;
const TRACKS = { type: "number", min: 1, max: 12, step: 1, condition: GRID } as const;
const ALIGN = [
  { value: "stretch", label: "Stretch" },
  { value: "start", label: "Start" },
  { value: "center", label: "Center" },
  { value: "end", label: "End" },
];

// These variables hold a track list: the generator writes N as N equal tracks.
export const CONTAINER_TRACK_VARIABLES = ["--np-container-columns", "--np-container-rows"];

export const containerSections: SettingSections = {
  additional: "Additional",
};

export const containerSettings: ContentField[] = [
  {
    key: "layout",
    type: "select",
    label: "Layout",
    default: "flex",
    options: [
      { value: "flex", label: "Flexbox" },
      { value: "grid", label: "Grid" },
    ],
  },
  {
    key: "contentWidth",
    type: "select",
    label: "Content Width",
    default: "boxed",
    agentDescription:
      "Boxed puts the children in an inner wrapper box, centered, with the width of Content Max Width. The container itself is the outer box. Full Width has no wrapper: the children sit directly in the container.",
    options: [
      { value: "boxed", label: "Boxed" },
      { value: "full", label: "Full Width" },
    ],
  },
  {
    key: "card",
    type: "boolean",
    label: "Card",
    default: false,
    description: "Gives the container a border, rounded corners, a shadow, and a background.",
    agentDescription:
      "On makes the container look like a card. With a Link, the whole card is a link, so put no link inside it. Use the flex settings for the layout of the card.",
  },
  {
    key: "htmlTag",
    type: "select",
    label: "HTML Tag",
    section: "additional",
    default: "div",
    options: CONTAINER_TAGS.map((tag) => ({ value: tag, label: tag })),
    description: "With a, put no link inside the container: a link in a link is not valid HTML.",
  },
  {
    key: "link",
    type: "text",
    label: "Link",
    section: "additional",
    placeholder: "https://",
    regex: LINK,
    maxLength: 2048,
    description: `${LINK_HINT} Overrides an href in the custom attributes.`,
    condition: LINKABLE,
  },
  {
    key: "newTab",
    type: "boolean",
    label: "Open in New Tab",
    section: "additional",
    default: false,
    condition: LINKABLE,
  },
];

export const containerStyleSettings: StyleField[] = [
  {
    key: "flexDirection",
    type: "select",
    label: "Direction",
    cssVariable: "--np-container-direction",
    agentDescription: "Unset means column: the children sit below each other. Set row to put them side by side.",
    options: [
      { value: "row", label: "Row" },
      { value: "column", label: "Column" },
      { value: "row-reverse", label: "Row Reverse" },
      { value: "column-reverse", label: "Column Reverse" },
    ],
    condition: FLEXBOX,
  },
  {
    key: "contentMaxWidth",
    type: "length",
    label: "Content Max Width",
    cssVariable: "--np-container-max-width",
    min: 0,
    max: 10000,
    condition: { terms: [{ name: "contentWidth", value: "boxed" }] },
  },
  {
    key: "justifyContent",
    type: "select",
    label: "Justify Content",
    cssVariable: "--np-container-justify-content",
    options: [
      { value: "start", label: "Start" },
      { value: "center", label: "Center" },
      { value: "end", label: "End" },
      { value: "space-between", label: "Space Between" },
      { value: "space-around", label: "Space Around" },
      { value: "space-evenly", label: "Space Evenly" },
    ],
    condition: FLEXBOX,
  },
  {
    key: "alignItems",
    type: "select",
    label: "Align Items",
    cssVariable: "--np-container-align-items",
    options: ALIGN,
    condition: FLEXBOX,
  },
  {
    key: "flexWrap",
    type: "select",
    label: "Wrap",
    cssVariable: "--np-container-wrap",
    options: [
      { value: "nowrap", label: "No Wrap" },
      { value: "wrap", label: "Wrap" },
    ],
    condition: FLEXBOX,
  },
  { key: "gridColumns", label: "Columns", cssVariable: CONTAINER_TRACK_VARIABLES[0], ...TRACKS },
  { key: "gridRows", label: "Rows", cssVariable: CONTAINER_TRACK_VARIABLES[1], ...TRACKS },
  {
    key: "gridAutoFlow",
    type: "select",
    label: "Auto Flow",
    cssVariable: "--np-container-auto-flow",
    options: [
      { value: "row", label: "Row" },
      { value: "column", label: "Column" },
    ],
    condition: GRID,
  },
  {
    key: "gridJustifyItems",
    type: "select",
    label: "Justify Items",
    cssVariable: "--np-container-justify-items",
    options: ALIGN,
    condition: GRID,
  },
  // Its own key, so each layout keeps its value.
  {
    key: "gridAlignItems",
    type: "select",
    label: "Align Items",
    cssVariable: "--np-container-grid-align-items",
    options: ALIGN,
    condition: GRID,
  },
  { key: "columnGap", label: "Column Gap", cssVariable: "--np-container-column-gap", ...GAP },
  { key: "rowGap", label: "Row Gap", cssVariable: "--np-container-row-gap", ...GAP },
];

// The save does not check element settings, so a link that fails the regex is left out here.
export function validLink(raw: unknown): string | undefined {
  return typeof raw === "string" && new RegExp(LINK).test(raw) ? raw : undefined;
}

// A card with a link is an a tag, whatever tag was chosen.
export function containerTag(settings: SettingsValues): ContainerTag {
  if (settings.card === true && validLink(settings.link)) return "a";
  return CONTAINER_TAGS.find((tag) => tag === settings.htmlTag) ?? "div";
}

export type LinkAttributes = { href?: string; target?: string; rel?: string };

// No attributes at all when the link is missing or invalid.
export function linkAttributes(settings: SettingsValues): LinkAttributes {
  const href = validLink(settings.link);
  if (!href) return {};
  return { href, ...(settings.newTab === true ? { target: "_blank", rel: "noopener" } : {}) };
}

export function containerLink(settings: SettingsValues): LinkAttributes {
  // The explicit undefined href overrides one from the custom attributes.
  return containerTag(settings) === "a" ? { href: undefined, ...linkAttributes(settings) } : {};
}

function isBoxed(settings: SettingsValues): boolean {
  return settings.contentWidth !== "full";
}

// The np-core-* classes are hooks for a theme. The element stylesheet reads the --np-container-*
// variables under them, and the global stylesheet sets their defaults on every container.
const CONTAINER_FULL_CLASS = "np-core-container--full";
const CONTAINER_INNER_CLASS = "np-core-container__inner";
const CONTAINER_GRID_CLASS = "np-core-container__grid";
const CONTAINER_FLEX_CLASS = "np-core-container__flex";

const ROOT_BOX = "box-border w-full min-w-0 p-2.5";
const FLEX_LAYOUT = `${CONTAINER_FLEX_CLASS} flex`;
const GRID_LAYOUT = `${CONTAINER_GRID_CLASS} grid`;
// The inner box fills the root, so a height on the root reaches the box that aligns the children.
const BOXED_ROOT = "flex flex-col";
const INNER_BOX = "mx-auto w-full flex-auto";

// The classes of the root tag and of the inner box, without the root's own classes.
export function containerClasses(settings: SettingsValues): { root: string; inner?: string } {
  const grid = settings.layout === "grid";
  const layout = grid ? GRID_LAYOUT : FLEX_LAYOUT;

  const card = settings.card === true ? " np-card" : "";

  if (isBoxed(settings)) {
    return { root: `${ROOT_BOX}${card} ${BOXED_ROOT}`, inner: `${CONTAINER_INNER_CLASS} ${INNER_BOX} ${layout}` };
  }
  return { root: `${ROOT_BOX}${card} ${CONTAINER_FULL_CLASS} ${layout}` };
}
