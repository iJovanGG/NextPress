import type { StoredForm } from "NextPress/db/queries/forms";

// What the form builder posts and what the save answers.

export type SaveFormResult = { ok: true; form: StoredForm } | { ok: false; error: string };

// What a client posts: untrusted until saveForm has checked it.
export interface SaveFormInput {
  id?: number;
  title: unknown;
  name: unknown;
  submitLabel: unknown;
  fields: unknown;
  options: unknown;
}
