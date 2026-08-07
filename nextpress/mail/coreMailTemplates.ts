import type { ManifestMailTemplate } from "./types";

export const CoreMails = {
  Welcome: "core:welcome",
  ResetPassword: "core:resetPassword",
} as const;

// "file:" paths are relative to the nextpress folder, core's addon folder.
export const CORE_MAIL_TEMPLATES: ManifestMailTemplate[] = [
  {
    name: CoreMails.Welcome,
    label: "Welcome",
    description: "Sent to a new user an admin creates, with their sign-in details.",
    mailFields: ["email", "password"],
    defaultSubject: "Your new account",
    defaultContent: {
      html: "file:mail/templates/welcome.html",
      text: "file:mail/templates/welcome.txt",
    },
  },
  {
    name: CoreMails.ResetPassword,
    label: "Reset password",
    description: "Sent when a user asks to reset their password.",
    mailFields: ["email", "passwordLink"],
    defaultSubject: "Reset your password",
    defaultContent: {
      html: "file:mail/templates/reset-password.html",
      text: "file:mail/templates/reset-password.txt",
    },
  },
];

