import type { RichTextNode } from "NextPress/components/input-controls/richtext";
import type { StoredFormField } from "./formTypes";

// Types and defaults only: the DB schema imports this module, so it must not pull in the validators.

export const FORM_TYPES = ["contact", "custom"] as const;

export type FormType = (typeof FORM_TYPES)[number];

// Each visitor may send a form `count` times in `minutes` minutes.
export interface RateLimitOptions {
  enabled: boolean;
  count: number;
  minutes: number;
}

export const DEFAULT_RATE_LIMIT: RateLimitOptions = { enabled: true, count: 5, minutes: 10 };

// The options of both types stay stored, so a type switch does not lose input.
export interface FormOptions {
  type: FormType;
  // One address or a comma list.
  sendTo: string;
  sendConfirmation: boolean;
  // The name of the email field that holds the visitor's address.
  confirmationField: string;
  targetUrl: string;
  // Custom forms with a file field. Optional, so forms saved before it still load.
  prepareUrl?: string;
  successText: RichTextNode[];
  sendAgain: boolean;
  sendAgainLabel: string;
  // Optional, so forms saved before it still load. A missing value counts as on.
  botDetection?: boolean;
  // Optional, so forms saved before it still load. A missing value counts as the default.
  rateLimit?: RateLimitOptions;
}

export const DEFAULT_FORM_OPTIONS: FormOptions = {
  type: "contact",
  sendTo: "",
  sendConfirmation: false,
  confirmationField: "",
  targetUrl: "",
  successText: [],
  sendAgain: false,
  sendAgainLabel: "Send again",
  botDetection: true,
  rateLimit: DEFAULT_RATE_LIMIT,
};

export function botDetectionOn(options: Pick<FormOptions, "botDetection">): boolean {
  return options.botDetection !== false;
}

export function rateLimitOf(options: Pick<FormOptions, "rateLimit">): RateLimitOptions {
  return options.rateLimit ?? DEFAULT_RATE_LIMIT;
}

export const DEFAULT_SUCCESS_TEXT = "Thank you. The form was sent.";

export function isEmailField(field: StoredFormField): boolean {
  return field.control.type === "text" && field.control.inputType === "email";
}
