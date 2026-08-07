// Always offered, never stored: the public page renders it, so it cannot be
// deleted.
export const PRIMARY_MENU = "primary";

export function parseStoredMenuNames(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((name): name is string => typeof name === "string")
    : [];
}

// Expects a trimmed name. Case-insensitive, so "Footer" and "footer" cannot
// both exist.
export function menuNameError(
  name: string,
  existing: string[]
): string | undefined {
  if (name === "") return "Enter a menu name.";

  const lower = name.toLowerCase();
  if (existing.some((other) => other.toLowerCase() === lower)) {
    return `A menu named "${name}" already exists.`;
  }

  return undefined;
}
