"use client";

import { useRef, useState } from "react";
import { REQUEST_RESET_FIELDS } from "NextPress/authentication/authFormFields";
import NextpressForm from "NextPress/forms/client/NextpressForm";
import NextpressFormBotDetection from "NextPress/forms/client/NextpressFormBotDetection";
import NextpressFormFields from "NextPress/forms/client/NextpressFormFields";
import NextpressFormSubmitButton from "NextPress/forms/client/NextpressFormSubmitButton";
import type { FormHandle } from "NextPress/forms/shared/formHandles";
import { typedEmail } from "./authFormParts";

// The sent message shows for every 200 answer, known email or not.
export default function ForgotPasswordView({
  email,
  onBack,
  submitLabel,
  sentMessage,
  inert,
}: {
  email: string;
  // Gets the email as typed, so the sign-in view starts with it.
  onBack: (email: string) => void;
  submitLabel: string;
  sentMessage: string;
  inert: boolean;
}) {
  const [sent, setSent] = useState(false);
  const form = useRef<FormHandle>(null);

  return (
    <>
      <NextpressForm
        ref={form}
        target="/api/auth/request-password-reset"
        fields={REQUEST_RESET_FIELDS}
        initialValues={{ email }}
        onSuccess={() => setSent(true)}
        inert={inert}
      >
        <NextpressFormFields />
        <NextpressFormBotDetection />
        <NextpressFormSubmitButton text={submitLabel} />
      </NextpressForm>

      {sent && <p className="np-login-sent mt-3 text-sm">{sentMessage}</p>}

      <button
        type="button"
        onClick={() => onBack(typedEmail(form))}
        className="mt-3 text-sm hover:underline"
      >
        Back to sign in
      </button>
    </>
  );
}
