import { VARIANT_LABELS } from "NextPress/media/uploadFlags";
import { allowedTypeList } from "NextPress/media/uploadPolicy";
import { VIEWPORTS } from "NextPress/page-builder/viewports";
import type {
  ElementSettingField,
  HostField,
  SettingCondition,
  SettingOption,
  SettingSections,
} from "./settingsTypes";

const SIZE = { type: "length", min: 0, max: 10000 } as const;
const STACK = { type: "number", min: -999, max: 9999, step: 1 } as const;
const FLEX = { type: "number", min: 0, max: 10, step: 1 } as const;
const SPAN = { type: "number", min: 1, max: 12, step: 1 } as const;

const IMAGE_TYPE: SettingCondition = { terms: [{ name: "backgroundType", value: "image" }] };
const VIDEO_TYPE: SettingCondition = { terms: [{ name: "backgroundType", value: "video" }] };
const GRADIENT_TYPE: SettingCondition = { terms: [{ name: "backgroundType", value: "gradient" }] };
const IMAGE_SET: SettingCondition = {
  terms: [IMAGE_TYPE, { terms: [{ name: "backgroundImage", operator: "!=", value: undefined }] }],
};

// The keyframes are in nextpress/styles/entrance-animations.css, as `np-<name>`.
export const ENTRANCE_ANIMATIONS = [
  "fade-in",
  "slide-up",
  "slide-down",
  "slide-left",
  "slide-right",
  "zoom-in",
  "pop",
] as const;

// The keyword custom CSS uses for the element. Not part of a longer name, a
// class (.this) or an id (#this).
export const THIS_KEYWORD = "(?<![\\w.#-])this(?![\\w-])";

// "not-allowed" shows as "Not allowed".
function options(...values: string[]): SettingOption[] {
  return values.map((value) => ({
    value,
    label: value.charAt(0).toUpperCase() + value.slice(1).replaceAll("-", " "),
  }));
}

// The keys of `fields` are the camelCase CSS property names, and `attributes`
// are HTML attributes. Every element has both, so an element must not declare
// one of its own keys.
const groups: {
  key: string;
  label: string;
  fields: HostField[];
  attributes?: HostField[];
}[] = [
    {
      key: "spacing",
      label: "Spacing",
      fields: [
        { key: "padding", type: "dimensions", label: "Padding", min: 0, max: 400 },
        { key: "margin", type: "dimensions", label: "Margin", min: -400, max: 400 },
      ],
    },

    {
      key: "attributes",
      label: "Attributes",
      fields: [],
      attributes: [
        {
          key: "cssId",
          type: "text",
          label: "CSS ID",
          description: "A letter, then letters, digits, - or _.",
          regex: "^[A-Za-z][\\w-]*$",
          maxLength: 100,
        },
        {
          key: "cssClasses",
          type: "text",
          label: "CSS Classes",
          description: "Class names separated by spaces.",
          regex: "^\\s*-?[A-Za-z_][\\w-]*(\\s+-?[A-Za-z_][\\w-]*)*\\s*$",
          maxLength: 500,
        },
      ],
    },

    {
      key: "size",
      label: "Size",
      fields: [
        { key: "width", label: "Width", ...SIZE, allowAuto: true },
        { key: "height", label: "Height", ...SIZE, allowAuto: true },
        { key: "minWidth", label: "Min Width", ...SIZE },
        { key: "maxWidth", label: "Max Width", ...SIZE },
        { key: "minHeight", label: "Min Height", ...SIZE },
        { key: "maxHeight", label: "Max Height", ...SIZE },
        {
          key: "aspectRatio",
          type: "select",
          label: "Aspect Ratio",
          options: options("auto", "1/1", "4/3", "3/2", "16/9", "21/9", "3/4", "9/16"),
        },
        { key: "overflow", type: "select", label: "Overflow", options: options("visible", "hidden", "auto") },
      ],
    },

    {
      key: "position",
      label: "Position",
      fields: [
        {
          key: "position",
          ignoreHover: true,
          type: "select",
          label: "Position",
          options: options("static", "relative", "absolute", "fixed", "sticky"),
        },
        {
          key: "inset",
          ignoreHover: true,
          type: "dimensions",
          label: "Offsets",
          min: -10000,
          max: 10000,
          default: { linked: false },
        },
        { key: "zIndex", label: "Z-index", ...STACK, ignoreHover: true },
        {
          key: "scrollMarginTop",
          ignoreHover: true,
          label: "Anchor Offset",
          description: "Space above the element when a link scrolls to it.",
          ...SIZE,
        },
      ],
    },

    {
      key: "flexItem",
      label: "Flex & grid item",
      fields: [
        {
          key: "alignSelf",
          ignoreHover: true,
          type: "select",
          label: "Align Self",
          options: options("auto", "start", "center", "end", "stretch", "baseline"),
        },
        {
          key: "justifySelf",
          ignoreHover: true,
          type: "select",
          label: "Justify Self",
          options: options("auto", "start", "center", "end", "stretch"),
        },
        { key: "order", label: "Order", ...STACK, ignoreHover: true },
        { key: "flexGrow", label: "Flex Grow", ...FLEX, ignoreHover: true },
        { key: "flexShrink", label: "Flex Shrink", ...FLEX, ignoreHover: true },
        { key: "flexBasis", label: "Flex Basis", ...SIZE, allowAuto: true, ignoreHover: true },
        { key: "gridColumn", label: "Column Span", description: "Grid cells to cover.", ...SPAN, ignoreHover: true },
        { key: "gridRow", label: "Row Span", description: "Grid cells to cover.", ...SPAN, ignoreHover: true },
      ],
    },

    {
      key: "typography",
      label: "Typography",
      fields: [
        { key: "typography", type: "typography", label: "Typography", supportsDarkmode: true },
        { key: "textShadow", supportsDarkmode: true, type: "textshadow", label: "Text Shadow" },
        {
          key: "textStrokeWidth",
          type: "length",
          label: "Text Stroke Width",
          min: 0,
          max: 20,
          units: ["px", "em", "rem"],
        },
        { key: "textStrokeColor", supportsDarkmode: true, type: "color", alpha: true, label: "Text Stroke Color" },
      ],
    },

    {
      key: "background",
      label: "Background",
      fields: [
        {
          key: "backgroundColor",
          supportsDarkmode: true,
          type: "color",
          alpha: true,
          label: "Color",
          agentDescription: "The solid color behind the content. It also shows through the transparent parts of a gradient or an image. Sets background-color.",
        },
        {
          key: "backgroundType",
          ignoreHover: true,
          type: "select",
          label: "Type",
          agentDescription:
            "Picks one type. The settings of the other types are removed from the elements CSS. Video plays a muted, looping video behind the content.",
          options: options("none", "gradient", "image", "video"),
        },
        {
          key: "backgroundGradient",
          supportsDarkmode: true,
          type: "gradient",
          label: "Gradient",
          agentDescription: "A gradient between two colors, either linear with an angle or radial. Sets background-image to a linear-gradient or a radial-gradient.",
          condition: GRADIENT_TYPE,
        },
        {
          key: "backgroundImage",
          type: "filepicker",
          label: "Image",
          agentDescription: "The picture that fills the background. Sets background-image to a url() of the file.",
          mediaTypes: allowedTypeList().filter((type) => type.startsWith("image/")),
          condition: IMAGE_TYPE,
        },
        {
          key: "backgroundBaseSize",
          ignoreHover: true,
          type: "select",
          label: "Base Size",
          description: "The file a normal screen loads. Sharper screens load a larger one.",
          agentDescription: "The file a normal screen loads. Sharper screens load a larger one. It changes the url() in background-image.",
          default: "full",
          options: options(...VARIANT_LABELS),
          condition: IMAGE_SET,
        },
        {
          key: "backgroundPosition",
          type: "select",
          label: "Position",
          agentDescription: "Where the image sits in the box. Sets background-position.",
          options: options(
            "center",
            "top",
            "bottom",
            "left",
            "right",
            "top left",
            "top right",
            "bottom left",
            "bottom right"
          ),
          condition: IMAGE_SET,
        },
        {
          key: "backgroundSize",
          type: "select",
          label: "Size",
          agentDescription:
            "How big the image is drawn. Auto keeps its own size, cover fills the box and may crop, contain shows the whole image and may leave gaps. Sets background-size.",
          options: options("auto", "cover", "contain"),
          condition: IMAGE_SET,
        },
        {
          key: "backgroundRepeat",
          type: "select",
          label: "Repeat",
          agentDescription: "Whether the image repeats to fill the box. Repeat tiles it both ways, no-repeat draws it once, repeat-x tiles across and repeat-y tiles down. Sets background-repeat.",
          options: options("repeat", "no-repeat", "repeat-x", "repeat-y"),
          condition: IMAGE_SET,
        },
        {
          key: "backgroundAttachment",
          ignoreHover: true,
          type: "select",
          label: "Attachment",
          agentDescription:
            "How the image moves when the page scrolls. Scroll moves it with the page, fixed keeps it still, local moves it with the content of the box. Sets background-attachment.",
          options: options("scroll", "fixed", "local"),
          condition: IMAGE_SET,
        },
        {
          key: "backgroundParallax",
          ignoreHover: true,
          type: "number",
          label: "Parallax (%)",
          description: "How much slower the image moves than the page. 0 is off, 50 is half speed. It sets the image size and vertical position.",
          agentDescription:
            "How much slower the image moves than the page, in percent. 0 is off, 50 moves it at half speed, 100 keeps it still. A script sets the image size and vertical position, so Size and the vertical part of Position have no effect. Sets --np-parallax.",
          min: 0,
          max: 100,
          step: 5,
          condition: {
            terms: [IMAGE_SET, { terms: [{ name: "backgroundAttachment", operator: "!=", value: "fixed" }] }],
          },
        },
        {
          key: "backgroundBlendMode",
          type: "select",
          label: "Blend Mode",
          agentDescription:
            "How the image or the gradient mixes with the background color under it. Sets background-blend-mode.",
          options: options(
            "normal",
            "multiply",
            "screen",
            "overlay",
            "darken",
            "lighten",
            "color-dodge",
            "color-burn",
            "hard-light",
            "soft-light",
            "difference",
            "exclusion",
            "hue",
            "saturation",
            "color",
            "luminosity"
          ),
          condition: { relation: "or", terms: [IMAGE_TYPE, GRADIENT_TYPE] },
        },
        {
          key: "backgroundClip",
          type: "select",
          label: "Clip",
          description: "Text shows the background through the letters.",
          agentDescription: "Text shows the background through the letters. Sets background-clip.",
          options: options("border-box", "padding-box", "content-box", "text"),
          // Clip cannot crop the video, which is its own element.
          condition: { terms: [{ name: "backgroundType", operator: "!=", value: "video" }] },
        },
        {
          key: "backgroundVideoOverlay",
          supportsDarkmode: true,
          type: "color",
          alpha: true,
          label: "Video Overlay",
          description: "A color over the video. Use opacity to make the video darker or lighter.",
          agentDescription:
            "A color layer over the background video and under the content, to keep the content readable. Sets the color of the ::after layer of the element.",
          condition: VIDEO_TYPE,
        },
      ],
      // The renderers put the video in the box, so it stays in the node settings.
      attributes: [
        {
          key: "backgroundVideo",
          type: "filepicker",
          label: "Video",
          description: "Plays muted and in a loop, and covers the box. One file for all viewports.",
          agentDescription:
            "The video that plays behind the content: muted, in a loop, and cropped to cover the box. One file for all viewports; Type turns it on or off for each viewport.",
          mediaTypes: allowedTypeList().filter((type) => type.startsWith("video/")),
          condition: VIDEO_TYPE,
        },
        {
          key: "backgroundVideoPoster",
          type: "filepicker",
          label: "Poster",
          description: "Shows until the video plays.",
          agentDescription: "The picture that shows until the video plays, also where the browser does not play it.",
          mediaTypes: allowedTypeList().filter((type) => type.startsWith("image/")),
          condition: VIDEO_TYPE,
        },
      ],
    },

    {
      key: "border",
      label: "Border",
      fields: [
        {
          key: "borderStyle",
          type: "select",
          label: "Style",
          options: options("none", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"),
        },
        { key: "borderWidth", type: "dimensions", label: "Width", min: 0, max: 100, units: ["px", "em", "rem"] },
        { key: "borderColor", supportsDarkmode: true, type: "color", alpha: true, label: "Color" },
        {
          key: "borderRadius",
          type: "dimensions",
          label: "Radius",
          min: 0,
          max: 1000,
          labels: ["top left", "top right", "bottom right", "bottom left"],
        },
        {
          key: "outlineStyle",
          type: "select",
          label: "Outline Style",
          options: options("none", "solid", "dashed", "dotted", "double"),
        },
        { key: "outlineWidth", type: "length", label: "Outline Width", min: 0, max: 100, units: ["px", "em", "rem"] },
        { key: "outlineColor", supportsDarkmode: true, type: "color", alpha: true, label: "Outline Color" },
        {
          key: "outlineOffset",
          type: "length",
          label: "Outline Offset",
          min: -100,
          max: 100,
          units: ["px", "em", "rem"],
        },
      ],
    },

    {
      key: "effects",
      label: "Effects",
      fields: [
        { key: "opacity", type: "number", label: "Opacity", min: 0, max: 1, step: 0.05 },
        { key: "boxShadow", supportsDarkmode: true, type: "boxshadow", label: "Box Shadow" },
        {
          key: "transform",
          type: "transform",
          label: "Transform",
          description: "The layout around the element does not change.",
        },
        { key: "filter", type: "filter", label: "Filter" },
        {
          key: "transition",
          type: "transition",
          label: "Transition",
          description: "Animates a change, for example to the hover style.",
          ignoreHover: true,
        },
        {
          key: "backdropFilter",
          type: "filter",
          label: "Backdrop Filter",
          description: "Applies to what is behind the element. Needs a see-through background.",
        },
        {
          key: "mixBlendMode",
          type: "select",
          label: "Blend Mode",
          options: options(
            "normal",
            "multiply",
            "screen",
            "overlay",
            "darken",
            "lighten",
            "color-dodge",
            "color-burn",
            "hard-light",
            "soft-light",
            "difference",
            "exclusion",
            "hue",
            "saturation",
            "color",
            "luminosity"
          ),
        },
        {
          key: "isolation",
          ignoreHover: true,
          type: "select",
          label: "Isolation",
          description: "Isolate keeps the blend modes of the children inside this element.",
          options: options("auto", "isolate"),
        },
      ],
    },

    {
      key: "entranceAnimation",
      label: "Entrance Animation",
      fields: [
        {
          key: "animationName",
          type: "select",
          label: "Animation",
          default: "none",
          options: options("none", ...ENTRANCE_ANIMATIONS),
          ignoreViewport: true,
          ignoreHover: true,
        },
        {
          key: "animationPlay",
          type: "select",
          label: "Play",
          default: "load",
          options: [
            { value: "load", label: "On page load" },
            { value: "scroll", label: "When scrolled into view" },
          ],
          ignoreViewport: true,
          ignoreHover: true,
        },
        {
          key: "animationOffset",
          type: "number",
          label: "Trigger Point (%)",
          description:
            "How far above the bottom of the screen the element must come before it plays, in percent of the screen height. 0 plays it as soon as it shows.",
          default: 15,
          min: 0,
          max: 100,
          step: 5,
          condition: { terms: [{ name: "animationPlay", value: "scroll" }] },
          ignoreViewport: true,
          ignoreHover: true,
        },
        {
          key: "animationDuration",
          type: "number",
          label: "Duration (ms)",
          default: 600,
          min: 0,
          max: 10000,
          step: 50,
          ignoreViewport: true,
          ignoreHover: true,
        },
        {
          key: "animationTimingFunction",
          type: "select",
          label: "Timing",
          default: "ease-out",
          options: options("ease", "linear", "ease-in", "ease-out", "ease-in-out"),
          ignoreViewport: true,
          ignoreHover: true,
        },
        {
          key: "animationDelay",
          type: "number",
          label: "Delay (ms)",
          default: 0,
          min: 0,
          max: 10000,
          step: 50,
          ignoreViewport: true,
          ignoreHover: true,
        },
      ],
    },

    {
      key: "responsive",
      label: "Responsive",
      fields: [
        {
          key: "hideOn",
          type: "toggles",
          label: "Hide on",
          description: "The element is hidden on the published page at these widths.",
          options: VIEWPORTS.map((viewport) => ({ value: viewport.id, label: viewport.label })),
          ignoreViewport: true,
          ignoreHover: true,
        },
      ],
    },

    {
      key: "behavior",
      label: "Behavior",
      fields: [
        {
          key: "cursor",
          ignoreHover: true,
          type: "select",
          label: "Cursor",
          options: options("auto", "default", "pointer", "text", "move", "grab", "not-allowed", "help"),
        },
        {
          key: "pointerEvents",
          ignoreHover: true,
          type: "select",
          label: "Pointer Events",
          description: "None lets clicks pass through to what is under the element.",
          options: options("auto", "none"),
        },
        {
          key: "userSelect",
          type: "select",
          label: "User Select",
          options: options("auto", "none", "text", "all"),
          ignoreHover: true,
        },
        {
          key: "visibility",
          ignoreHover: true,
          type: "select",
          label: "Visibility",
          description: "Hidden keeps the space of the element.",
          options: options("visible", "hidden"),
        },
      ],
    },

    {
      key: "customCss",
      label: "Custom CSS",
      fields: [
        {
          key: "customCss",
          type: "css",
          label: "CSS",
          description: "Each selector must begin with this, the element. For example: this:hover { opacity: 0.8; }",
          placeholder: "this { }",
          rows: 8,
          maxLength: 10000,
          scopeKeyword: "this",
          highlights: [{ pattern: THIS_KEYWORD, color: "#9333ea", bold: true }],
          ignoreViewport: true,
          ignoreHover: true,
        },
      ],
      attributes: [
        {
          key: "customAttributes",
          type: "attributes",
          label: "Custom Attributes",
          description:
            "One per line, as name|value, for example data-track|hero. Event attributes (on...), id, class and style are not allowed.",
          placeholder: "data-track|hero",
          rows: 4,
          maxLength: 2000,
        },
      ],
    },
  ];

// The host fields of the Advanced tab, which every element gets. They never
// reach the element: they become rules for its node class (see pageCss.ts).
export const hostStyleSettings: ElementSettingField[] = groups.flatMap(({ key, fields }) =>
  fields.map((field) => ({
    ...field,
    section: key,
    perViewport: !field.ignoreViewport,
    hasHover: !field.ignoreViewport && !field.ignoreHover,
  }))
);

// HTML attribute fields of the Advanced tab. They stay in the node settings,
// and the renderers put them on the element's box.
export const attributeSettings: ElementSettingField[] = groups.flatMap(({ key, attributes = [] }) =>
  attributes.map((field) => ({ ...field, section: key }))
);

// The Advanced tab's own sections. An element's sections are in the Content
// and Style tabs, so the same key in both maps is not a conflict.
export const advancedSections: SettingSections = Object.fromEntries(
  groups.map(({ key, label }) => [key, label])
);

const HOST_KEYS = new Set([...hostStyleSettings, ...attributeSettings].map((field) => field.key));

const NODE_STYLE_KEYS = new Set(
  hostStyleSettings.filter((field) => field.ignoreViewport).map((field) => field.key)
);

export function isHostKey(key: string): boolean {
  return HOST_KEYS.has(key);
}

// One value for all viewports, in `nodes` of the style map.
export function isNodeStyleKey(key: string): boolean {
  return NODE_STYLE_KEYS.has(key);
}

export function hostField(key: string): ElementSettingField | undefined {
  return [...hostStyleSettings, ...attributeSettings].find((field) => field.key === key);
}

// An element's style fields keep their value for each viewport, and have a hover
// value only with a hover variable, or with hasHover on a target field.
export function styleFields(fields: ElementSettingField[] = []): ElementSettingField[] {
  return fields.map((field) => ({
    ...field,
    perViewport: true,
    hasHover: field.hoverCssVariable !== undefined || (field.cssTarget !== undefined && field.hasHover === true),
  }));
}

// Every field the generator reads for an element: its content, its style and
// the host fields.
export function withHostSettings(
  content: ElementSettingField[] = [],
  style: ElementSettingField[] = []
): ElementSettingField[] {
  return [...content, ...style, ...hostStyleSettings, ...attributeSettings];
}
