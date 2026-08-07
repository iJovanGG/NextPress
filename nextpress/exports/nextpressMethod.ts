// Type only: a value import would bundle every method into dist/exports.
import type { NextpressMethods } from "NextPress/methods/nextpressMethods";

export function nextpressMethod<Name extends keyof NextpressMethods>(
  name: Name
): NextpressMethods[Name] {
  const method = globalThis.__NEXTPRESS_METHODS__?.[name];
  if (!method) throw new Error(`[nextpress] method "${name}" is not registered`);

  return method;
}
