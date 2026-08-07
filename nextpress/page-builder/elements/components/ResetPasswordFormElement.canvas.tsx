"use client";

import ResetPasswordFormElement from "./ResetPasswordFormElement";

// The canvas URL has no token, so the live element would show its error there.
export default function ResetPasswordFormCanvas(props: { settings?: Record<string, unknown>; [prop: string]: unknown }) {
  return <ResetPasswordFormElement {...props} previewToken="preview" />;
}
