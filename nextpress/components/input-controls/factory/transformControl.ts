import TransformControl from "NextPress/components/input-controls/components/TransformControl";
import { emptyOf } from "NextPress/components/input-controls/emptyOf";
import { defineControl, isRecord, noRule, type ControlOfType, type ControlSettings } from "./defineControl";

export function transformControl(settings: ControlSettings<"transform">): ControlOfType<"transform"> {
  return defineControl("transform", settings, {
    component: TransformControl,
    hasShape: isRecord,
    shapeError: "Must be a transform value.",
    rules: noRule,
    empty: emptyOf,
  });
}
