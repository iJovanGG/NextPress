"use client";

import { controlFor } from "../registry";
import type { ControlConfig } from "../types";

// A null value is a control that was emptied while it has a default. It shows empty, so the default does not come back.
function withoutEmptied(config: ControlConfig): ControlConfig {
  const emptied = (config.value as unknown) === null;
  return emptied ? { ...config, value: undefined, default: undefined } : config;
}

// Renders the control for config.type.
export default function ControlInput(config: ControlConfig) {
  const control = controlFor(config.type);
  if (!control) return null;

  const { Component } = control;
  return <Component {...withoutEmptied(config)} />;
}
