import type { ReactNode } from "react";
import type { ControlDeclaration } from "NextPress/components/input-controls/types";

// A control's config plus what the options form adds around it. The control's
// name is the option key.
export type OptionFieldDeclaration = ControlDeclaration & {
  label: string;
  // Rendered as HTML. Contract: developer-authored markup only -- never a site
  // option value, never user input.
  description?: string;
  // Label beside the control rather than above it.
  inline?: boolean;

  // Rendered beside the description. A node, not markup, so it may be
  // interactive where `description` cannot be.
  after?: ReactNode;
};

export type OptionField = OptionFieldDeclaration & {
  // The stored value, or the default when nothing is stored.
  value: unknown;
};

export interface SaveOptionsState {
  message?: string;
  error?: string;
}

// The form posts every field at once, so a handler sees a complete set rather
// than a stream of single writes.
export type SaveOptionsAction = (
  previous: SaveOptionsState,
  formData: FormData,
) => Promise<SaveOptionsState>;
