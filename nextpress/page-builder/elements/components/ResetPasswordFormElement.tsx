"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { resetPasswordFields } from "NextPress/authentication/authFormFields";
import NextpressForm from "NextPress/forms/client/NextpressForm";
import NextpressFormBotDetection from "NextPress/forms/client/NextpressFormBotDetection";
import NextpressFormFields from "NextPress/forms/client/NextpressFormFields";
import NextpressFormSubmitButton from "NextPress/forms/client/NextpressFormSubmitButton";
import type { DocumentContext } from "NextPress/page-builder/registry/types";
import { AuthCard, AuthHeading, AuthLink } from "./authFormParts";

// The route checks that the two passwords match, and it answers a dead link with the text to show.
function ResetForm({ token, submitLabel, inert }: { token: string; submitLabel: string; inert: boolean }) {
  const [done, setDone] = useState(false);
  const fields = useMemo(() => resetPasswordFields(token), [token]);

  if (done) {
    return (
      <>
        <p className="text-sm">Your password is changed.</p>
        <AuthLink href="/login">Go to sign in</AuthLink>
      </>
    );
  }

  return (
    <>
      <NextpressForm target="/api/auth/reset-password" fields={fields} onSuccess={() => setDone(true)} inert={inert}>
        <NextpressFormFields />
        <NextpressFormBotDetection />
        <NextpressFormSubmitButton text={submitLabel} />
      </NextpressForm>

      <AuthLink href="/login">Back to sign in</AuthLink>
    </>
  );
}

function NoToken() {
  return (
    <>
      <p className="text-sm">This link is not valid.</p>
      <AuthLink href="/login">Back to sign in</AuthLink>
    </>
  );
}

// The URL does not change while the page is open.
function subscribeNever(): () => void {
  return () => {};
}

function readToken(): string | null {
  return new URLSearchParams(window.location.search).get("token");
}

function readTokenOnServer(): undefined {
  return undefined;
}

function renderBody(token: string | null | undefined, submitLabel: string, inert: boolean) {
  if (token === undefined) return null;
  if (!token) return <NoToken />;
  return <ResetForm token={token} submitLabel={submitLabel} inert={inert} />;
}

export default function ResetPasswordFormElement({
  settings = {},
  previewToken,
  documentContext,
}: {
  settings?: Record<string, unknown>;
  documentContext?: DocumentContext;
  // The canvas has no token in its URL, so it passes one to show the form.
  previewToken?: string;
  // PageElementComponent passes an open prop bag; the index signature is what
  // makes this assignable to it.
  [prop: string]: unknown;
}) {
  // undefined on the server, which cannot see the URL: guessing "no token"
  // would flash an error on a good link.
  const urlToken = useSyncExternalStore(subscribeNever, readToken, readTokenOnServer);
  const token = previewToken ?? urlToken;

  const submitLabel = String(settings.submitLabel ?? "Set new password");

  return (
    <AuthCard>
      <AuthHeading
        title={String(settings.title ?? "Choose a new password")}
        description={String(settings.description ?? "")}
        typography={settings.titleTypography}
      />

      {renderBody(token, submitLabel, documentContext === "builder")}
    </AuthCard>
  );
}
