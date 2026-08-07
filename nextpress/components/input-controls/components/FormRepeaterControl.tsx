"use client";

import { useMemo } from "react";
import RepeaterList, { type RepeaterItemControls } from "./RepeaterList";
import type { RepeaterItemField } from "../factory/controlTypes";
import type { RepeaterControlConfig, RepeaterSubField } from "../types";

export type FormRepeaterProps = Omit<RepeaterControlConfig, "fields"> & { fields: RepeaterItemField[] };

// The repeater of a form in code: each item is a factory call, so the repeater renders and checks the items with their own factories.
export default function FormRepeaterControl({ fields, ...props }: FormRepeaterProps) {
  const { subFields, itemControls } = useMemo(() => itemsOf(fields), [fields]);
  return <RepeaterList {...props} fields={subFields} itemControls={itemControls} />;
}

function itemsOf(fields: RepeaterItemField[]): { subFields: RepeaterSubField[]; itemControls: RepeaterItemControls } {
  const subFields = fields.map(subFieldOf);
  const itemControls = Object.fromEntries(fields.map((field) => [field.key, field.control]));
  return { subFields, itemControls: itemControls as unknown as RepeaterItemControls };
}

// The settings of the control, with the parts of the factory left out: the repeater passes the settings on as props.
function subFieldOf({ key, label, description, control }: RepeaterItemField): RepeaterSubField {
  const { component: _component, validate: _validate, emptyValue: _emptyValue, ...settings } = control;
  return { ...settings, key, label, description } as unknown as RepeaterSubField;
}
