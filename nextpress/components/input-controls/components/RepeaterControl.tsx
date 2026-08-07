"use client";

import { useMemo } from "react";
import ControlInput from "./ControlInput";
import RepeaterList, { type RepeaterItemControls } from "./RepeaterList";
import type { RepeaterControlConfig } from "../types";
import { validateControlValue } from "../validators";

// The repeater of the page builder: each sub-field is a control from the control registry.
export default function RepeaterControl(props: RepeaterControlConfig) {
  const itemControls = useMemo<RepeaterItemControls>(
    () =>
      Object.fromEntries(
        props.fields.map((field) => [field.key, { component: ControlInput, validate: (value: unknown) => validateControlValue(field, value) }])
      ),
    [props.fields]
  );
  return <RepeaterList {...props} itemControls={itemControls} />;
}
