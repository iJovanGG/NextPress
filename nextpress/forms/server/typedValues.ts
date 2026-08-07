// A posted or stored value of unknown type, read as the type its field has.

export function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function numberOf(value: unknown): number | undefined {
  return isNumber(value) ? value : undefined;
}

export function textOf(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
