"use client";

import { useRef, useState } from "react";
import { LOGIN_FIELDS } from "NextPress/authentication/authFormFields";
import NextpressForm from "NextPress/forms/client/NextpressForm";
import NextpressFormBotDetection from "NextPress/forms/client/NextpressFormBotDetection";
import NextpressFormFields from "NextPress/forms/client/NextpressFormFields";
import NextpressFormSubmitButton from "NextPress/forms/client/NextpressFormSubmitButton";
import type { FormHandle } from "NextPress/forms/shared/formHandles";
import type { DocumentContext } from "NextPress/page-builder/registry/types";
import ForgotPasswordView from "./ForgotPasswordView";
import { AuthCard, AuthHeading, typedEmail } from "./authFormParts";

// The whole form is one element rather than separate field elements: nothing
// passes context down the element tree -- children arrive as opaque rendered
// nodes -- so split fields could not share the submit handler or the error.

// Only a same-origin path is followed, so a crafted ?next= cannot bounce the
// user to another site with their session freshly set.
function safeRedirect(target: string | undefined, fallback: string): string {
  if (!target) return fallback;
  if (!target.startsWith("/") || target.startsWith("//")) return fallback;
  return target;
}

// The promise never ends: the page leaves, and until then the form stays busy.
function followRedirect(): Promise<void> {
  const redirectTarget = new URLSearchParams(window.location.search).get("next");
  // The login route knows where this user lands: the dashboard, or the home
  // page without cpanelAccess.
  window.location.assign(safeRedirect(redirectTarget ?? undefined, "/login"));
  return new Promise(() => {});
}

function SignInView({
  email,
  onForgot,
  submitLabel,
  inert,
}: {
  email: string;
  // Gets the email as typed, so the forgot view starts with it.
  onForgot: (email: string) => void;
  submitLabel: string;
  inert: boolean;
}) {
  const form = useRef<FormHandle>(null);

  return (
    <>
      <NextpressForm
        ref={form}
        target="/api/auth/login"
        fields={LOGIN_FIELDS}
        initialValues={{ email }}
        onSuccess={followRedirect}
        inert={inert}
      >
        <NextpressFormFields />
        <NextpressFormBotDetection />
        <NextpressFormSubmitButton text={submitLabel} sendingText="Signing in..." />
      </NextpressForm>

      <button
        type="button"
        onClick={() => onForgot(typedEmail(form))}
        className="mt-3 text-sm hover:underline"
      >
        Forgot password?
      </button>
    </>
  );
}

export default function LoginFormElement({
  settings = {},
  documentContext,
}: {
  settings?: Record<string, unknown>;
  documentContext?: DocumentContext;
  // PageElementComponent passes an open prop bag; the index signature is what
  // makes this assignable to it.
  [prop: string]: unknown;
}) {
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState("");
  // In the builder the form shows, and a send does nothing.
  const inert = documentContext === "builder";

  function showView(forgotView: boolean, emailAsTyped: string) {
    setEmail(emailAsTyped);
    setForgot(forgotView);
  }

  const signInTitle = String(settings.title ?? "Sign in");
  const forgotTitle = String(settings.forgotTitle ?? "Reset your password");
  const heading = forgot ? forgotTitle : signInTitle;
  const signInDescription = String(settings.description ?? "");
  const forgotDescription = String(settings.forgotDescription ?? "");
  const description = forgot ? forgotDescription : signInDescription;
  const sentMessage = String(
    settings.forgotSentMessage ?? "If an account exists for this email, we sent a link."
  );

  return (
    <AuthCard>
      <AuthHeading title={heading} description={description} typography={settings.titleTypography} />

      {forgot ? (
        <ForgotPasswordView
          email={email}
          onBack={(typed) => showView(false, typed)}
          submitLabel={String(settings.forgotSubmitLabel ?? "Send reset link")}
          sentMessage={sentMessage}
          inert={inert}
        />
      ) : (
        <SignInView
          email={email}
          onForgot={(typed) => showView(true, typed)}
          submitLabel={String(settings.submitLabel ?? "Sign in")}
          inert={inert}
        />
      )}
    </AuthCard>
  );
}
