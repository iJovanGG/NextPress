"use client";

import { emptiedValue } from "../emptyOf";
import { formatPlainTime } from "NextPress/helpers/siteDateFormat";
import { useSiteDateSettings } from "NextPress/site-options/SiteSettingsProvider";
import type { TimeControlConfig } from "../types";
import PickerInput from "./PickerInput";

export default function TimeControl({ default: fallback, value, ...rest }: TimeControlConfig) {
  const settings = useSiteDateSettings();
  const current = value ?? fallback ?? "";

  return (
    <PickerInput
      kind="time"
      shown={current === "" ? "" : formatPlainTime(settings, current)}
      placeholder="Select a time"
      value={current}
      cleared={emptiedValue({ type: "time" }, fallback)}
      {...rest}
    />
  );
}
