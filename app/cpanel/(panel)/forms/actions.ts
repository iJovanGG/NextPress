"use server";

import { revalidatePath } from "next/cache";
import {
  acknowledgeFormSubmission,
  acknowledgeFormSubmissions,
  deleteFormSubmissionById,
  deleteFormSubmissions,
  type FormSubmission,
  type ReadState,
} from "NextPress/db/queries/formSubmissions";
import { currentUser } from "NextPress/authentication/currentUser";
import { listSubmissionsOf } from "NextPress/forms/server/listSubmissions";
import { createForm } from "NextPress/forms/server/createForm";
import { deleteForm } from "NextPress/forms/server/deleteForm";
import { removeMarkedUploads } from "NextPress/uploads/removeMarkedUpload";
import type { SaveFormInput, SaveFormResult } from "NextPress/forms/shared/saveFormTypes";
import { saveForm } from "NextPress/forms/server/saveForm";
import { canCurrentUserManageForms } from "NextPress/guards/sectionGuards";

const DENIED = { ok: false, error: "Not allowed." } as const;

const INVALID_SUBMISSIONS = { ok: false, error: "The submissions are not valid." } as const;

// The ids come from the browser, so they are checked before a query.
function areValidIds(ids: unknown): boolean {
  return Array.isArray(ids) && ids.every(Number.isInteger);
}

// A server action is a public POST; the page's guard does not cover it.
export async function saveFormAction(input: SaveFormInput): Promise<SaveFormResult> {
  if (!(await canCurrentUserManageForms())) return DENIED;

  const result = await saveForm(input);
  if (result.ok) revalidatePath("/cpanel/forms");
  return result;
}

export async function createFormAction(title: string): Promise<SaveFormResult> {
  if (!(await canCurrentUserManageForms())) return DENIED;

  const result = await createForm(title);
  if (result.ok) revalidatePath("/cpanel/forms");
  return result;
}

export async function deleteFormAction(id: number): Promise<{ ok: true } | typeof DENIED> {
  if (!(await canCurrentUserManageForms())) return DENIED;

  await deleteForm(id);
  revalidatePath("/cpanel/forms");
  return { ok: true };
}

export async function fetchFormSubmissions(
  formId: number,
  page: number,
  perPage: number
): Promise<{ ok: true; submissions: FormSubmission[]; total: number } | typeof DENIED> {
  if (!(await canCurrentUserManageForms())) return DENIED;

  if (!Number.isInteger(formId)) return { ok: true, submissions: [], total: 0 };

  const pageSize = Math.min(Math.max(1, perPage), 100);
  const listed = await listSubmissionsOf(formId, page, pageSize);
  return { ok: true, ...listed };
}

export async function deleteFormSubmissionAction(id: number): Promise<{ ok: true } | typeof DENIED> {
  if (!(await canCurrentUserManageForms())) return DENIED;

  // The admin waits for the file deletes. A failed one is left to the upload sweep.
  const marked = await deleteFormSubmissionById(id);
  await removeMarkedUploads(marked);
  return { ok: true };
}

export async function deleteFormSubmissionsAction(ids: number[]): Promise<{ ok: true } | typeof DENIED | typeof INVALID_SUBMISSIONS> {
  if (!(await canCurrentUserManageForms())) return DENIED;
  if (!areValidIds(ids)) return INVALID_SUBMISSIONS;

  const marked = await deleteFormSubmissions(ids);
  await removeMarkedUploads(marked);
  return { ok: true };
}

export async function acknowledgeFormSubmissionAction(
  id: number
): Promise<({ ok: true } & ReadState) | { ok: false; error: string }> {
  const user = await currentUser();
  if (!user || !(await canCurrentUserManageForms())) return DENIED;

  const state = await acknowledgeFormSubmission(id, user.userId);
  if (!state) return { ok: false, error: "This submission no longer exists." };
  return { ok: true, ...state };
}

export async function acknowledgeFormSubmissionsAction(ids: number[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await currentUser();
  if (!user || !(await canCurrentUserManageForms())) return DENIED;
  if (!areValidIds(ids)) return INVALID_SUBMISSIONS;

  await acknowledgeFormSubmissions(ids, user.userId);
  return { ok: true };
}
