// The checks of a manifest `colors` key. Shared by the compile and by activation.
export const COLOR_NAME = /^[a-z][a-z0-9-]*$/;

const COLOR_KEYS = new Set(["name", "label", "showInColorPicker"]);

function colorFailures(color) {
  if (color === null || typeof color !== "object" || Array.isArray(color)) return ["color must be an object"];
  if (typeof color.name !== "string" || color.name === "") return ["color without a name"];

  const label = `color "${color.name}"`;
  const failures = [];
  if (!COLOR_NAME.test(color.name)) failures.push(`${label}: name must match ${COLOR_NAME}`);
  if (typeof color.label !== "string" || color.label.trim() === "") failures.push(`${label}: label must be a non-empty string`);
  if (color.showInColorPicker !== undefined && typeof color.showInColorPicker !== "boolean") {
    failures.push(`${label}: showInColorPicker must be a boolean`);
  }
  for (const key of Object.keys(color)) {
    if (!COLOR_KEYS.has(key)) failures.push(`${label}: ${key} is not a color key`);
  }
  return failures;
}

// A repeated name is a failure here. A name that another owner holds is not: the registry drops it.
export function colorsFailures(colors) {
  if (colors === undefined) return [];
  if (!Array.isArray(colors)) return ["colors must be an array"];

  const failures = colors.flatMap(colorFailures);
  const names = colors.map((color) => color?.name).filter((name) => typeof name === "string");
  const repeated = names.filter((name, index) => names.indexOf(name) !== index);
  for (const name of new Set(repeated)) failures.push(`duplicate color: ${name}`);
  return failures;
}
