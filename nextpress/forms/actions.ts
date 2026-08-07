"use server";

import type { PrepareResult, SubmissionPayload, SubmitResult } from "./shared/sendSubmission";

// A public POST, like the submit. It gets the upload tickets of the files of a stored form.
export async function prepareForm(payload: SubmissionPayload): Promise<PrepareResult> {
  const { prepareStoredForm } = await import("./server/submitStoredForm");
  return prepareStoredForm(payload);
}

// A public POST: visitors without a session submit forms too.
export async function submitForm(payload: SubmissionPayload): Promise<SubmitResult> {
  // Imported here, not at the top: the Form element imports this file, and the database
  // client throws at import without a connection string.
  const { currentUser } = await import("NextPress/authentication/currentUser");
  const { submitStoredForm } = await import("./server/submitStoredForm");

  const user = await currentUser();
  return submitStoredForm(payload, user?.userId);
}
