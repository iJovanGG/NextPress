import type { ContentField, SettingCondition, StyleField } from "NextPress/page-builder/element-settings/settingsTypes";
import { allowedTypeList } from "NextPress/media/uploadPolicy";
import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { PublicPickedMedia } from "NextPress/media/pickedMedia";

export const GALLERY_LAYOUTS = ["normal", "masonry"] as const;
export const CAROUSEL_RATIOS = ["auto", "1/1", "4/3", "3/2", "16/9", "21/9"] as const;
export const OBJECT_FITS = ["cover", "contain"] as const;
export const COUNTER_LABEL_TAGS = ["p", "span", "div", "h2", "h3", "h4", "h5", "h6"] as const;
export const SEPARATORS = ["none", "comma", "dot", "space"] as const;

const IMAGE_TYPES = allowedTypeList().filter((type) => type.startsWith("image/"));

export const imageSettings: ContentField[] = [
  { key: "image", type: "filepicker", label: "Image", mediaTypes: IMAGE_TYPES },
  {
    key: "alt",
    type: "text",
    label: "Alt Text",
    description: "Leave empty to use the alt text of the media file.",
  },
];

const GAP_FIELD = {
  key: "gap",
  type: "length",
  label: "Gap",
  min: 0,
  max: 1000,
} as const;

export const gallerySettings: ContentField[] = [
  { key: "images", type: "gallery", label: "Images", mediaTypes: IMAGE_TYPES },
  {
    key: "layout",
    type: "select",
    label: "Layout",
    default: "normal",
    options: [
      { value: "normal", label: "Normal" },
      { value: "masonry", label: "Masonry" },
    ],
  },
  { key: "lightbox", type: "boolean", label: "Lightbox", default: true },
];

export const galleryStyleSettings: StyleField[] = [
  {
    key: "columns",
    type: "number",
    label: "Columns",
    cssVariable: "--np-gallery-columns",
    min: 1,
    max: 12,
    step: 1,
  },
  { ...GAP_FIELD, cssVariable: "--np-gallery-gap" },
];

const IS_DESCRIBED: SettingCondition = { terms: [{ name: "source", value: "described" }] };
const IS_GALLERY: SettingCondition = { terms: [{ name: "source", operator: "!=", value: "described" }] };

export const carouselStyleSettings: StyleField[] = [
  {
    key: "headerTypography",
    type: "typography",
    label: "Header Typography",
    cssTarget: ".np-core-carousel__header",
    supportsDarkmode: true,
    condition: IS_DESCRIBED,
  },
  {
    key: "descriptionTypography",
    type: "typography",
    label: "Description Typography",
    cssTarget: ".np-core-carousel__description",
    supportsDarkmode: true,
    condition: IS_DESCRIBED,
  },
  {
    key: "slidesPerView",
    type: "number",
    label: "Slides in View",
    cssVariable: "--np-carousel-slides",
    min: 1,
    max: 6,
    step: 1,
  },
  { ...GAP_FIELD, cssVariable: "--np-carousel-gap" },
  { key: "slideMaxWidth", type: "length", label: "Slide Max Width", cssVariable: "--np-carousel-max-width", min: 0 },
  // Not `aspectRatio`: that key belongs to a host field.
  {
    key: "slideRatio",
    type: "select",
    label: "Aspect Ratio",
    cssVariable: "--np-carousel-ratio",
    options: CAROUSEL_RATIOS.map((value) => ({ value, label: value === "auto" ? "Auto" : value.replace("/", ":") })),
  },
  {
    key: "objectFit",
    type: "select",
    label: "Object Fit",
    cssVariable: "--np-carousel-fit",
    options: [
      { value: "cover", label: "Cover" },
      { value: "contain", label: "Contain" },
    ],
  },
];

export const carouselSettings: ContentField[] = [
  {
    key: "source",
    type: "select",
    label: "Images From",
    default: "gallery",
    options: [
      { value: "gallery", label: "Gallery" },
      { value: "described", label: "Images with descriptions" },
    ],
  },
  { key: "images", type: "gallery", label: "Images", mediaTypes: IMAGE_TYPES, condition: IS_GALLERY },
  {
    key: "slides",
    type: "repeater",
    label: "Slides",
    itemTitle: "{header}",
    condition: IS_DESCRIBED,
    fields: [
      { key: "image", type: "filepicker", label: "Image", mediaTypes: IMAGE_TYPES },
      { key: "header", type: "text", label: "Header", maxLength: 200 },
      { key: "description", type: "textarea", label: "Description", maxLength: 500 },
    ],
  },
  {
    key: "captionPosition",
    type: "select",
    label: "Description Position",
    default: "below",
    condition: IS_DESCRIBED,
    options: [
      { value: "above", label: "Above the image" },
      { value: "below", label: "Below the image" },
    ],
  },
  { key: "arrows", type: "boolean", label: "Arrows", default: true },
  { key: "dots", type: "boolean", label: "Dots", default: true },
  {
    key: "effect",
    type: "select",
    label: "Effect",
    description: "Fade shows one slide at a time.",
    default: "slide",
    options: [
      { value: "slide", label: "Slide" },
      { value: "fade", label: "Fade" },
    ],
  },
  { key: "speed", type: "number", label: "Speed (seconds)", min: 0, max: 3, step: 0.1, default: 0.4 },
  { key: "loop", type: "boolean", label: "Infinite Loop", default: false },
  { key: "rewind", type: "boolean", label: "Rewind", description: "Used when Infinite Loop is off.", default: true },
  { key: "center", type: "boolean", label: "Center Active Slide", default: false },
  {
    key: "showOthers",
    type: "boolean",
    label: "Show Other Slides",
    description: "Shows the slides next to the active one, and centers the active slide. Not used by the Fade effect.",
    default: false,
  },
  { key: "mouseDrag", type: "boolean", label: "Mouse Drag", default: true },
  { key: "autoplay", type: "boolean", label: "Autoplay", default: false },
  {
    key: "delay",
    type: "number",
    label: "Delay (seconds)",
    min: 1,
    max: 30,
    step: 1,
    default: 5,
  },
  { key: "pauseOnHover", type: "boolean", label: "Pause on Hover", default: true },
  {
    key: "respectReducedMotion",
    type: "boolean",
    label: "Respect Reduced Motion",
    description: "When on, a visitor whose system asks for less motion sees no autoplay.",
    default: true,
  },
];

export const counterSettings: ContentField[] = [
  { key: "start", type: "number", label: "Start", default: 0, min: -1000000000, max: 1000000000 },
  { key: "end", type: "number", label: "End", default: 100, min: -1000000000, max: 1000000000 },
  { key: "duration", type: "number", label: "Duration (seconds)", default: 2, min: 0, max: 60, step: 0.1 },
  {
    key: "respectReducedMotion",
    type: "boolean",
    label: "Respect Reduced Motion",
    description: "When on, a visitor whose system asks for less motion sees no count-up.",
    default: false,
  },
  { key: "decimals", type: "number", label: "Decimals", default: 0, min: 0, max: 3, step: 1 },
  {
    key: "separator",
    type: "select",
    label: "Thousands Separator",
    default: "comma",
    options: [
      { value: "none", label: "None" },
      { value: "comma", label: "Comma" },
      { value: "dot", label: "Dot" },
      { value: "space", label: "Space" },
    ],
  },
  { key: "prefix", type: "text", label: "Prefix", maxLength: 20 },
  { key: "suffix", type: "text", label: "Suffix", maxLength: 20 },
  { key: "label", type: "text", label: "Label", maxLength: 200 },
  {
    key: "labelTag",
    type: "select",
    label: "Label Tag",
    default: "p",
    options: COUNTER_LABEL_TAGS.map((value) => ({ value, label: value })),
  },
  {
    key: "labelPosition",
    type: "select",
    label: "Label Position",
    default: "below",
    options: [
      { value: "above", label: "Above the number" },
      { value: "below", label: "Below the number" },
    ],
  },
];

export const counterStyleSettings: StyleField[] = [
  {
    key: "numberTypography",
    type: "typography",
    label: "Number Typography",
    cssTarget: ".np-core-counter__number",
    supportsDarkmode: true,
  },
  {
    key: "labelTypography",
    type: "typography",
    label: "Label Typography",
    cssTarget: ".np-core-counter__label",
    supportsDarkmode: true,
  },
];

// A stored value is not revalidated on read, so a number outside its range
// falls back rather than reaching the page.
export function numberIn(raw: unknown, min: number, max: number, fallback: number): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= min && raw <= max ? raw : fallback;
}

const GROUP_MARKS = { none: "", comma: ",", dot: ".", space: " " } as const;

// A dot separator gives a comma decimal mark; each other separator gives a dot.
export function formatCount(value: number, decimals: number, separator: (typeof SEPARATORS)[number]): string {
  const [whole, fraction] = Math.abs(value).toFixed(decimals).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP_MARKS[separator]);
  const mark = separator === "dot" ? "," : ".";
  return `${value < 0 ? "-" : ""}${grouped}${fraction ? mark + fraction : ""}`;
}

// The files of one picked image: every size as a srcset, the large size as the
// fallback src, and the full size for a lightbox.
export function imageFile(image: PublicPickedMedia) {
  const media = new NextpressMedia(image);
  const chosen = image.sizes.large ?? image.sizes.full;
  return {
    src: media.url("large"),
    srcSet: media.srcset() || undefined,
    fullSrc: media.url("full"),
    width: chosen.width,
    height: chosen.height,
    alt: image.alt ?? "",
  };
}

// What the browser reads to pick a file of the srcset: the full screen width on a
// narrow screen, else one column or slide of the screen width.
export function imageSizes(perRow: number): string {
  return `(max-width: 640px) 100vw, calc(100vw / ${perRow})`;
}

// The slides of a carousel: the gallery images, or the repeater items that have an image.
// A stored value is not revalidated on read, so an item without a usable image is skipped.
export function carouselSlides(settings: Record<string, unknown>) {
  if (settings.source !== "described") {
    return pickedImages(settings.images).map((image) => ({ image: imageFile(image), header: "", description: "" }));
  }
  if (!Array.isArray(settings.slides)) return [];
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return settings.slides.flatMap((item) => {
    const [image] = pickedImages([item?.image]);
    return image ? [{ image: imageFile(image), header: text(item.header), description: text(item.description) }] : [];
  });
}

// The images of a gallery value that have a usable full size; anything else is skipped.
export function pickedImages(raw: unknown): PublicPickedMedia[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is PublicPickedMedia =>
      typeof item === "object" && item !== null && typeof item.sizes?.full?.key === "string"
  );
}
