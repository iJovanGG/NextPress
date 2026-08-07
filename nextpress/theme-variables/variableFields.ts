import type { TypographySetting, TypographyValue } from "NextPress/components/input-controls/types";

// Shared with the client form, so this file has no server import.

// A color on the Variables page. The name is the part of the variable name after "--color-".
export interface ColorField {
  name: string;
  label: string;
  // Lists the color in the builder color picker.
  showInColorPicker?: boolean;
}

// The site colors in defaultColors.css, by the part of the variable name after "--color-".
export const COLOR_FIELDS: readonly ColorField[] = [
  { name: "background", label: "Background", showInColorPicker: true },
  { name: "background-dark", label: "Background, dark", showInColorPicker: true },
  { name: "card", label: "Card", showInColorPicker: true },
  { name: "card-dark", label: "Card, dark", showInColorPicker: true },
  { name: "border", label: "Border", showInColorPicker: true },
  { name: "border-dark", label: "Border, dark", showInColorPicker: true },
  { name: "divider", label: "Divider" },
  { name: "divider-dark", label: "Divider, dark" },
  { name: "primary", label: "Primary", showInColorPicker: true },
  { name: "secondary", label: "Secondary", showInColorPicker: true },
  { name: "accent", label: "Accent", showInColorPicker: true },
  { name: "success", label: "Success" },
  { name: "success-soft", label: "Success background" },
  { name: "warn", label: "Warn" },
  { name: "warn-soft", label: "Warn background" },
  { name: "error", label: "Error" },
  { name: "error-soft", label: "Error background" },
  { name: "info", label: "Info" },
  { name: "info-soft", label: "Info background" },
];

// The key names the saved value. The selector is the one its rule styles.
export const TYPOGRAPHY_ELEMENTS = [
  { key: "body", label: "Body", selector: ".np-main-content" },
  { key: "h1", label: "Heading 1", selector: "h1" },
  { key: "h2", label: "Heading 2", selector: "h2" },
  { key: "h3", label: "Heading 3", selector: "h3" },
  { key: "h4", label: "Heading 4", selector: "h4" },
  { key: "h5", label: "Heading 5", selector: "h5" },
  { key: "h6", label: "Heading 6", selector: "h6" },
  { key: "p", label: "Paragraph", selector: "p" },
  { key: "a", label: "Link", selector: "a" },
  { key: "a-hover", label: "Link, hover", selector: "a:hover" },
  { key: "span", label: "Span", selector: "span" },
  { key: "li", label: "List item", selector: "li" },
  { key: "blockquote", label: "Quote", selector: "blockquote" },
  { key: "strong", label: "Strong", selector: "strong" },
  { key: "small", label: "Small", selector: "small" },
] as const;

// Line clamp writes display and overflow, so it has no place in a global rule.
export const EXCLUDED_TYPOGRAPHY: TypographySetting[] = ["lineClamp"];

export interface ElementTypography extends TypographyValue {
  colorDark?: string;
}

export interface ThemeVariables {
  colors: Record<string, string>;
  typography: Record<string, ElementTypography>;
}

// The form posts this name once for each stored color that has no field, because its addon is inactive.
export const KEPT_COLORS_FIELD = "colors-kept";
export const colorFieldName = (name: string) => `color.${name}`;
export const typographyFieldName = (key: string) => `typography.${key}`;
export const typographyDarkFieldName = (key: string) => `typography-dark.${key}`;
