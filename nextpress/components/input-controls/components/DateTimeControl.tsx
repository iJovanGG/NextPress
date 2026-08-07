"use client";

import { emptiedValue } from "../emptyOf";
import { formatPlainDateTime } from "NextPress/helpers/siteDateFormat";
import { useSiteDateSettings } from "NextPress/site-options/SiteSettingsProvider";
import type { DateTimeControlConfig } from "../types";
import PickerInput from "./PickerInput";

export default function DateTimeControl({ default: fallback, value, ...rest }: DateTimeControlConfig) {
  const settings = useSiteDateSettings();
  const current = value ?? fallback ?? "";

  return (
    <PickerInput
      kind="datetime-local"
      shown={current === "" ? "" : formatPlainDateTime(settings, current)}
      placeholder="Select a date and time"
      value={current}
      cleared={emptiedValue({ type: "datetime" }, fallback)}
      {...rest}
    />
  );
}
