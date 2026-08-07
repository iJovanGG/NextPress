"use client";

import { useRef, useState } from "react";
import type { RichTextNode } from "NextPress/components/input-controls/richtext";
import { renderRichText } from "NextPress/page-builder/elements/richTextRenderer";
import type { FormHandle } from "../shared/formHandles";
import { DEFAULT_SUCCESS_TEXT } from "../shared/formOptions";
import type { SubmitResult } from "../shared/sendSubmission";
import NextpressForm, { type NextpressFormProps } from "./NextpressForm";
import NextpressFormBotDetection from "./NextpressFormBotDetection";
import NextpressFormFields from "./NextpressFormFields";
import NextpressFormSubmitButton, { DEFAULT_FORM_BUTTON_CLASS } from "./NextpressFormSubmitButton";

const JUSTIFY_CLASSES = { start: "justify-start", center: "justify-center", end: "justify-end" };

type ClassicNextpressFormProps = NextpressFormProps & {
  children?: never;
  // Shows the bot detection widget before the submit button. Without the site keys, it shows nothing.
  botDetection?: boolean;
  submitLabel: string;
  buttonClassName?: string;
  buttonAlignment?: keyof typeof JUSTIFY_CLASSES;
  successText?: RichTextNode[];
  sendAgain?: boolean;
  sendAgainLabel?: string;
};

function SuccessText({ successText }: { successText: RichTextNode[] | undefined }) {
  if (successText && successText.length > 0) return <div className="np-form__success">{renderRichText(successText)}</div>;
  return <p className="np-form__success">{DEFAULT_SUCCESS_TEXT}</p>;
}

function SuccessCheck() {
  return (
    <span className="np-form__check">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

// A form with all fields and one submit button, set by props. For a custom layout, use NextpressForm.
export default function ClassicNextpressForm({
  botDetection = true,
  submitLabel,
  buttonClassName,
  buttonAlignment = "start",
  successText,
  sendAgain = false,
  sendAgainLabel = "Send again",
  onSuccess,
  onReset,
  className,
  ...form
}: ClassicNextpressFormProps) {
  const [sent, setSent] = useState(false);
  const formHandle = useRef<FormHandle>(null);

  function showOverlayAndNotify(result: SubmitResult, handle: FormHandle) {
    formHandle.current = handle;
    setSent(true);
    return onSuccess?.(result, handle);
  }

  // Any reset hides the overlay, also one from a `ref` or a child.
  function hideOverlayAndNotify() {
    setSent(false);
    onReset?.();
  }

  return (
    <div className={`np-form-wrapper ${sent ? "np-form--sent" : ""}`}>
      <NextpressForm {...form} className={className} onSuccess={showOverlayAndNotify} onReset={hideOverlayAndNotify}>
        <NextpressFormFields />
        {botDetection && <NextpressFormBotDetection />}
        <div className={`np-core-form__actions flex ${JUSTIFY_CLASSES[buttonAlignment]}`}>
          <NextpressFormSubmitButton text={submitLabel} classes={buttonClassName} />
        </div>
      </NextpressForm>
      {/* The live region stays in the page, so a screen reader announces the text that fills it. */}
      <div role="status" className="np-form__announce">
        {sent && (
          <div className="np-form__overlay">
            <SuccessCheck />
            <SuccessText successText={successText} />
            {sendAgain && (
              <button type="button" onClick={() => formHandle.current?.reset()} className={buttonClassName ?? DEFAULT_FORM_BUTTON_CLASS}>
                {sendAgainLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
