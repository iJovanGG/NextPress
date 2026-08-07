import type {
  ConditionGroup,
  ConditionTerm,
  ElementSettingField,
  SettingCondition,
  SettingField,
  SettingsValues,
} from "./settingsTypes";

function isGroup(
  term: ConditionTerm | ConditionGroup
): term is ConditionGroup {
  return Array.isArray((term as ConditionGroup).terms);
}

function toArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value];
}

function compare(actual: unknown, term: ConditionTerm): boolean {
  const expected = term.value;

  switch (term.operator ?? "==") {
    case "==":
      return actual === expected;
    case "!=":
      return actual !== expected;
    case "in":
      return toArray(expected).includes(actual);
    case "!in":
      return !toArray(expected).includes(actual);
    case "contains":
      return Array.isArray(actual)
        ? actual.includes(expected)
        : String(actual ?? "").includes(String(expected ?? ""));
    case "!contains":
      return Array.isArray(actual)
        ? !actual.includes(expected)
        : !String(actual ?? "").includes(String(expected ?? ""));
    case "<":
      return Number(actual) < Number(expected);
    case "<=":
      return Number(actual) <= Number(expected);
    case ">":
      return Number(actual) > Number(expected);
    case ">=":
      return Number(actual) >= Number(expected);
    default:
      return true;
  }
}

export function evaluateCondition(
  condition: SettingCondition | undefined,
  values: SettingsValues
): boolean {
  if (!condition) return true;

  const relation = condition.relation ?? "and";
  // An empty group is vacuously true rather than hiding the field.
  if (condition.terms.length === 0) return true;

  const results = condition.terms.map((term) =>
    isGroup(term)
      ? evaluateCondition(term, values)
      : compare(values[term.name], term)
  );

  return relation === "or" ? results.some(Boolean) : results.every(Boolean);
}

export function visibleFields<F extends ElementSettingField>(
  fields: F[],
  values: SettingsValues
): F[] {
  return fields.filter((field) => evaluateCondition(field.condition, values));
}

export function defaultValues(fields: ElementSettingField[]): SettingsValues {
  const values: SettingsValues = {};
  for (const field of fields) {
    if ("default" in field && field.default !== undefined) {
      values[field.key] = field.default;
    }
  }
  return values;
}

// What an element actually receives: stored values over defaults, with fields
// whose conditions fail removed -- so a hidden setting never reaches the render
// while its value stays in storage.
export function resolveSettings(
  fields: ElementSettingField[],
  stored: SettingsValues
): SettingsValues {
  const merged = { ...defaultValues(fields), ...stored };
  const resolved: SettingsValues = {};

  for (const field of visibleFields(fields, merged)) {
    if (merged[field.key] !== undefined) resolved[field.key] = merged[field.key];
  }

  return resolved;
}

// A picked file with its media id removed.
function withoutMediaId(value: object): SettingsValues {
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "mediaId"));
}

// What a live element gets. A file picker or gallery value loses its media
// id(s), so the public HTML cannot list the media table; the builder keeps
// them for the save.
export function sanitizeSettings(
  fields: ElementSettingField[],
  settings: SettingsValues
): SettingsValues {
  const sanitized = { ...settings };

  for (const field of fields) {
    const value = sanitized[field.key];

    if (field.type === "filepicker" && typeof value === "object" && value !== null) {
      sanitized[field.key] = withoutMediaId(value);
    }

    if (field.type === "gallery" && Array.isArray(value)) {
      sanitized[field.key] = value.map((item) =>
        typeof item === "object" && item !== null ? withoutMediaId(item) : item
      );
    }

    if (field.type === "repeater" && Array.isArray(value)) {
      sanitized[field.key] = value.map((item) =>
        typeof item === "object" && item !== null
          ? sanitizeSettings(field.fields, item as SettingsValues)
          : item
      );
    }
  }

  return sanitized;
}

// The current values of the keys a field names in `dependsOn`, for its options
// loader.
export function dependencyValuesFor(
  field: SettingField,
  values: SettingsValues
): SettingsValues {
  return Object.fromEntries(
    (field.dependsOn ?? []).map((key) => [key, values[key]])
  );
}
