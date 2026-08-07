"use client";

import { emptiedValue } from "../emptyOf";
import { formatPlainDate } from "NextPress/helpers/siteDateFormat";
import { useSiteDateSettings } from "NextPress/site-options/SiteSettingsProvider";
import type { DateControlConfig } from "../types";
import PickerInput from "./PickerInput";

export default function DateControl({ default: fallback, value, ...rest }: DateControlConfig) {
  const settings = useSiteDateSettings();
  const current = value ?? fallback ?? "";

  return (
    <PickerInput
      kind="date"
      shown={current === "" ? "" : formatPlainDate(settings, current)}
      placeholder="Select a date"
      value={current}
      cleared={emptiedValue({ type: "date" }, fallback)}
      {...rest}
    />
  );
}
