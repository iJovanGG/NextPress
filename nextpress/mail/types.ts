export interface MailContent {
  html: string;
  // May be empty: the mail then has an html part only.
  text: string;
}

// A mail as core or an addon declares it. The registry holds it with any
// "file:" content already read, so every value here is plain text.
export interface MailTemplateDeclaration {
  // "owner:name" by convention, e.g. "core:welcome".
  name: string;
  owner: string;
  label: string;
  description: string;
  // The {{tokens}} the subject and content may use, and the params a send must
  // supply.
  mailFields: string[];
  defaultSubject: string;
  defaultContent: MailContent;
}

// As a manifest writes it. A content value starting with "file:" is a path
// relative to the manifest that declares it.
export type ManifestMailTemplate = Omit<MailTemplateDeclaration, "owner">;

// What a send and the edit page read: the declaration merged with the admin's
// edited copy, when one exists.
export interface ResolvedMailTemplate {
  name: string;
  owner: string;
  label: string;
  description: string;
  mailFields: string[];
  subject: string;
  content: MailContent;
  edited: boolean;
}

export interface EditedMailTemplate {
  name: string;
  label: string;
  description: string;
  subject: string;
  htmlContent: string;
  textContent: string;
}
