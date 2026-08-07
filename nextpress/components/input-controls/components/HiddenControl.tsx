"use client";

import { jsonFieldValue } from "../emptyOf";
import { type HiddenControlConfig } from "../types";

// Something else on the screen sets the value, so only the posted input is
// rendered.
export default function HiddenControl({ name, id, value }: HiddenControlConfig) {
  return <input type="hidden" id={id} name={name} value={jsonFieldValue({ type: "hidden" }, value)} />;
}
