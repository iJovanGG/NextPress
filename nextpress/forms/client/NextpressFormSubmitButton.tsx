"use client";

import { useFormInternals } from "./NextpressFormContext";

// The classes of a primary Button element, so a theme styles form buttons and Button elements in one place.
// A page passes its own button class instead.
export const DEFAULT_FORM_BUTTON_CLASS = "np-form__button np-core-button__link np-core-button--primary np-core-button--md";

function Spinner() {
  return (
    <svg className="np-form__spinner" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="4" opacity="0.25" />
      <path d="M22 12a10 10 0 0 0-10-10" fill="none" stroke="currentColor" strokeWidth="4" />
    </svg>
  );
}

interface NextpressFormSubmitButtonProps {
  text: string;
  // Shown while the form is busy. Without it, the button keeps `text`.
  sendingText?: string;
  // Replaces the default classes. `np-form__submit` stays.
  classes?: string;
}

// Disabled while the form is busy or an error shows.
export default function NextpressFormSubmitButton({ text, sendingText = text, classes = DEFAULT_FORM_BUTTON_CLASS }: NextpressFormSubmitButtonProps) {
  const { busy, hasError } = useFormInternals();

  return (
    <button type="submit" className={`np-form__submit ${classes}`} disabled={busy || hasError}>
      {busy && <Spinner />}
      {busy ? sendingText : text}
    </button>
  );
}
