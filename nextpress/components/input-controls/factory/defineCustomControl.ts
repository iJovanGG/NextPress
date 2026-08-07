import type { ComponentType } from "react";
import type { CustomControlConfig, InCode } from "./controlTypes";
import { buildControl, type ControlBehavior } from "./defineControl";

// No "use client": a route imports the factory of a custom control to check a form on the server.

// The settings that a factory of a custom control takes: the config, with no `type`, no value and no host props.
export type ControlSettingsOf<Config extends CustomControlConfig> = Omit<InCode<Config>, "type">;

export type CustomControlOf<Config extends CustomControlConfig> = InCode<Config> & ControlBehavior;

export interface CustomControlParts<Config extends CustomControlConfig> {
  component: ComponentType<Config>;
  hasShape: (value: unknown, control: CustomControlOf<Config>) => boolean;
  shapeError: string;
  // A rule of the value, after the shape check. An empty value never reaches it.
  rules?: (control: CustomControlOf<Config>, value: NonNullable<Config["value"]>) => string | undefined;
  // What a submission carries when the visitor leaves the field empty.
  empty: () => unknown;
}

const CUSTOM_TYPE = /^custom:[a-z0-9-]+$/;

// The value must be plain JSON data, because a post to a URL carries nothing else.
// A file goes through the file upload control.
export function defineCustomControl<Config extends CustomControlConfig>(
  type: Config["type"],
  settings: ControlSettingsOf<Config>,
  parts: CustomControlParts<Config>
): CustomControlOf<Config> {
  // The compiler removes types without a check, so a plain JavaScript addon needs this check too.
  if (!CUSTOM_TYPE.test(type)) {
    throw new Error(`A custom control type must match "custom:<name>", got "${type}".`);
  }

  return buildControl<CustomControlOf<Config>>(type, settings, {
    component: parts.component as ComponentType<never>,
    hasShape: parts.hasShape,
    shapeError: parts.shapeError,
    rules: (control, value) => parts.rules?.(control, value as NonNullable<Config["value"]>),
    empty: parts.empty,
  });
}
