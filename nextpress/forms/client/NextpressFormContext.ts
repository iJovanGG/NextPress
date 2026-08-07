"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { FormField } from "../shared/formTypes";

export type FormStatus = "editing" | "sending" | "sent";

// What the children of a NextpressForm read from it.
export interface NextpressFormState {
  fields: FormField[];
  renderField: (field: FormField) => ReactNode;
  // The form sends, or waits for a control handler before a send.
  busy: boolean;
  // An error shows that blocks Send: a field error, or an error that a handler set.
  hasError: boolean;
  status: FormStatus;
  // Sends the form with the checks of a click on a submit button. Nothing happens while busy or after a send.
  submit: () => void;
  // Starts the form again. Nothing happens while busy.
  reset: () => void;
  botDetectionWidget: BotDetectionWidgetState;
}

// What a NextpressFormBotDetection needs from its form.
export interface BotDetectionWidgetState {
  // The form is the builder canvas, so no widget shows.
  inert: boolean;
  run: number;
  onToken: (token: string | undefined) => void;
  onScriptError: () => void;
  onWidgetError: () => void;
  // A shown widget calls this, so the form waits for its token. The returned function undoes it.
  register: () => () => void;
}

export const NextpressFormContext = createContext<NextpressFormState | null>(null);

export function useFormInternals(): NextpressFormState {
  const state = useContext(NextpressFormContext);
  if (!state) throw new Error("This component must be inside a NextpressForm.");
  return state;
}
