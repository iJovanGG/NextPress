// An empty string counts as not set.
export function nonEmptyText(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export const kebabCase = (part: string) => part.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
