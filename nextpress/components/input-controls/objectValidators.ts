import {
  LENGTH_UNITS,
  type DimensionsControlConfig,
  type DimensionsValue,
  type GalleryControlConfig,
  type IconControlSetting,
  type LengthControlConfig,
  type TypographyValue,
} from "./types";

// The validators of the object and list controls. They need no sanitizer, so a public form can import them.
// No "use client": the save action validates with these on the server.

type DimensionsRules = Pick<DimensionsControlConfig, "min" | "max" | "units">;
type LengthRules = Pick<LengthControlConfig, "min" | "max" | "units" | "allowAuto">;
type GalleryRules = Pick<GalleryControlConfig, "minItems" | "maxItems">;

const SIDES = ["top", "right", "bottom", "left"] as const;

export function validateDimensions(
  field: DimensionsRules,
  value: unknown
): string | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return "Must be a dimensions value";
  }

  const dimensions = value as DimensionsValue;
  // The controls' own fallback, so a field declaring no `units` accepts
  // exactly what its dropdown offers.
  const units: readonly string[] = field.units ?? LENGTH_UNITS;

  if (dimensions.unit !== undefined && !units.includes(dimensions.unit)) {
    return `Unit must be one of ${units.join(", ")}`;
  }

  for (const side of SIDES) {
    const measure = dimensions[side];
    if (measure === undefined) continue;

    if (typeof measure !== "number" || Number.isNaN(measure)) {
      return `${side} must be a number`;
    }
    if (field.min !== undefined && measure < field.min) {
      return `${side} must be at least ${field.min}`;
    }
    if (field.max !== undefined && measure > field.max) {
      return `${side} must be at most ${field.max}`;
    }
  }

  return undefined;
}

export function validateLength(
  field: LengthRules,
  value: unknown
): string | undefined {
  if (value === "auto") return field.allowAuto ? undefined : "auto is not allowed";
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return "Must be a length";
  }

  const { size, unit } = value as { size?: unknown; unit?: unknown };
  const units: readonly string[] = field.units ?? LENGTH_UNITS;

  if (typeof unit !== "string" || !units.includes(unit)) {
    return `Unit must be one of ${units.join(", ")}`;
  }
  if (typeof size !== "number" || !Number.isFinite(size)) return "Must be a number";
  if (field.min !== undefined && size < field.min) return `Must be at least ${field.min}`;
  if (field.max !== undefined && size > field.max) return `Must be at most ${field.max}`;

  return undefined;
}

// The labels are the host's display copies; a host that stores the choice
// checks the values against its own source.
export function validateMultiSelect(
  _field: unknown,
  value: unknown
): string | undefined {
  const valid =
    Array.isArray(value) &&
    value.every(
      (entry) =>
        typeof entry === "object" &&
        entry !== null &&
        typeof entry.value === "string" &&
        typeof entry.label === "string"
    );
  return valid ? undefined : "Must be a list of options";
}

// The form posts the chosen option's value only.
export function validateSearchSelect(
  _field: unknown,
  value: unknown
): string | undefined {
  return typeof value === "string" ? undefined : "Must be an option value";
}

const TYPOGRAPHY_UNIT_FIELDS = [
  "fontSizeUnit",
  "letterSpacingUnit",
  "wordSpacingUnit",
  "textDecorationThicknessUnit",
  "textUnderlineOffsetUnit",
] as const satisfies readonly (keyof TypographyValue)[];

export const TYPOGRAPHY_UNITS: readonly string[] = ["px", "em", "rem", "%"];

const TYPOGRAPHY_NUMBERS = [
  "fontSize",
  "lineHeight",
  "letterSpacing",
  "wordSpacing",
  "textDecorationThickness",
  "textUnderlineOffset",
  "lineClamp",
] as const satisfies readonly (keyof TypographyValue)[];

// Shape only. What reaches CSS is separately constrained at render time --
// sanitizeFontFamily rejects anything that is not a plain font stack -- so this
// guards the stored value rather than the stylesheet.
export function validateTypography(
  _field: unknown,
  value: unknown
): string | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return "Must be a typography value";
  }

  const typography = value as TypographyValue;

  for (const key of TYPOGRAPHY_NUMBERS) {
    const measure = typography[key];
    if (measure === undefined) continue;
    if (typeof measure !== "number" || Number.isNaN(measure)) {
      return `${key} must be a number`;
    }
  }

  for (const key of TYPOGRAPHY_UNIT_FIELDS) {
    const unit = typography[key];
    if (unit === undefined) continue;
    if (!TYPOGRAPHY_UNITS.includes(unit)) {
      return `${key} must be one of ${TYPOGRAPHY_UNITS.join(", ")}`;
    }
  }

  return undefined;
}

// Shared by validateFilePicker and validateGallery: a picked file's shape.
export function filePickerShapeProblem(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return "Must be a picked file";
  }

  const { mediaId, sizes } = value as { mediaId?: unknown; sizes?: { full?: { key?: unknown } } };
  if (typeof mediaId !== "number" || !Number.isInteger(mediaId) || mediaId <= 0) {
    return "Must name a media file";
  }
  if (typeof sizes?.full?.key !== "string") return "Must have a full size";

  return undefined;
}

// Shape only. Whether the file exists and may be used is a database question,
// which the save answers on the server.
export function validateFilePicker(
  _field: unknown,
  value: unknown
): string | undefined {
  return filePickerShapeProblem(value);
}

// Shape only, same as the file picker: an ordered list of picked files, each
// naming a distinct media id. Whether a file still exists is a database
// question, answered on save.
export function validateGallery(field: GalleryRules, value: unknown): string | undefined {
  if (!Array.isArray(value)) return "Must be a list";

  for (const item of value) {
    const problem = filePickerShapeProblem(item);
    if (problem) return problem;
  }

  const ids = value.map((item) => (item as { mediaId: number }).mediaId);
  if (new Set(ids).size !== ids.length) return "The same file is listed twice";

  if (field.minItems !== undefined && value.length < field.minItems) {
    return `Choose at least ${field.minItems}`;
  }
  if (field.maxItems !== undefined && value.length > field.maxItems) {
    return `Choose at most ${field.maxItems}`;
  }

  return undefined;
}

function isPositiveNumber(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isWholePixels(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

// The shape only: a name that is not in the library renders as no icon, so an old page still saves.
export function validateIcon(_field: unknown, value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "Must be an icon value.";

  const icon = value as Partial<Record<keyof IconControlSetting, unknown>>;
  if (typeof icon.name !== "string") return "Name must be text";
  if (!isWholePixels(icon.width)) return "Width must be a whole number of 1 or more";
  if (!isWholePixels(icon.height)) return "Height must be a whole number of 1 or more";
  if (typeof icon.color !== "string") return "Color must be text";
  if (icon.strokeWidth !== undefined && !isPositiveNumber(icon.strokeWidth)) return "Stroke width must be a number above 0";

  return undefined;
}
