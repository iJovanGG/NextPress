import { and, count, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type DbExecutor } from "../client";
import { user } from "../schema/auth";
import { fileUploads, type FileUploadVisibility } from "../schema/fileUploads";
import type { SubmissionField } from "NextPress/forms/shared/formTypes";
import { recordUploadSweepWake, wakeUploadSweep } from "NextPress/uploads/uploadSweepWake";
import { formSubmissions, formSubmissionUploads } from "../schema/formSubmissions";

export interface FormSubmission {
  id: number;
  fields: SubmissionField[];
  // The email address the visitor typed.
  submittedBy: string | null;
  // The name of the user who sent it, when a signed-in user did.
  userName: string | null;
  createdAt: Date;
  // Null while unread. Stays set when the reader's account is deleted.
  readByDate: Date | null;
  readByName: string | null;
}

export interface FormSubmissionInput {
  formId: number;
  userId: string | undefined;
  fields: SubmissionField[];
  submittedBy: string | null;
  uploadIds: string[];
}

// Run it in the transaction of the file commit, so the links exist for every committed upload.
export async function insertFormSubmission(input: FormSubmissionInput, executor: DbExecutor = db): Promise<{ id: number }> {
  const { formId, userId, fields, submittedBy, uploadIds } = input;
  const [inserted] = await executor
    .insert(formSubmissions)
    .values({ formId, userId: userId ?? null, fields, submittedBy })
    .returning({ id: formSubmissions.id });

  if (uploadIds.length > 0) {
    await executor.insert(formSubmissionUploads).values(uploadIds.map((uploadId) => ({ submissionId: inserted.id, uploadId })));
  }
  return inserted;
}

// Newest first.
export async function listFormSubmissions(
  formId: number,
  page: number,
  perPage: number
): Promise<{ submissions: FormSubmission[]; total: number }> {
  const where = eq(formSubmissions.formId, formId);
  const reader = alias(user, "reader");

  const submissions = await db
    .select({
      id: formSubmissions.id,
      fields: formSubmissions.fields,
      submittedBy: formSubmissions.submittedBy,
      userName: user.name,
      createdAt: formSubmissions.createdAt,
      readByDate: formSubmissions.readByDate,
      readByName: reader.name,
    })
    .from(formSubmissions)
    .leftJoin(user, eq(user.id, formSubmissions.userId))
    .leftJoin(reader, eq(reader.id, formSubmissions.readBy))
    .where(where)
    .orderBy(desc(formSubmissions.createdAt), desc(formSubmissions.id))
    .limit(perPage)
    .offset((Math.max(1, page) - 1) * perPage);

  const [counted] = await db.select({ value: count() }).from(formSubmissions).where(where);

  return { submissions, total: counted?.value ?? 0 };
}

export interface MarkedUpload {
  id: string;
  key: string;
  visibility: FileUploadVisibility;
}

// The cascade deletes the links, and their trigger marks the committed uploads in the same transaction.
async function deleteSubmissionsWhere(where: SQL): Promise<MarkedUpload[]> {
  const marked = await db.transaction(async (tx) => {
    const found = await tx
      .select({ id: fileUploads.id, key: fileUploads.key, visibility: fileUploads.visibility })
      .from(formSubmissionUploads)
      .innerJoin(formSubmissions, eq(formSubmissions.id, formSubmissionUploads.submissionId))
      .innerJoin(fileUploads, eq(fileUploads.id, formSubmissionUploads.uploadId))
      .where(and(where, eq(fileUploads.status, "committed")));
    await tx.delete(formSubmissions).where(where);
    if (found.length > 0) await recordUploadSweepWake(tx);
    return found;
  });

  if (marked.length > 0) wakeUploadSweep();
  return marked;
}

export async function deleteFormSubmissionById(id: number): Promise<MarkedUpload[]> {
  return deleteSubmissionsWhere(eq(formSubmissions.id, id));
}

// All or none.
export async function deleteFormSubmissions(ids: number[]): Promise<MarkedUpload[]> {
  if (ids.length === 0) return [];
  return deleteSubmissionsWhere(inArray(formSubmissions.id, ids));
}

export interface ReadState {
  readByDate: Date;
  readByName: string | null;
}

// An acknowledged submission keeps its first reader. Returns the stored state, or undefined for an unknown id.
export async function acknowledgeFormSubmission(id: number, readerId: string): Promise<ReadState | undefined> {
  await db
    .update(formSubmissions)
    .set({ readBy: readerId, readByDate: new Date() })
    .where(and(eq(formSubmissions.id, id), isNull(formSubmissions.readByDate)));

  const [stored] = await db
    .select({ readByDate: formSubmissions.readByDate, readByName: user.name })
    .from(formSubmissions)
    .leftJoin(user, eq(user.id, formSubmissions.readBy))
    .where(eq(formSubmissions.id, id));
  if (!stored?.readByDate) return undefined;
  return { readByDate: stored.readByDate, readByName: stored.readByName };
}

// One statement for the whole list. Submissions that are already read keep their first reader.
export async function acknowledgeFormSubmissions(ids: number[], readerId: string): Promise<void> {
  if (ids.length === 0) return;

  await db
    .update(formSubmissions)
    .set({ readBy: readerId, readByDate: new Date() })
    .where(and(inArray(formSubmissions.id, ids), isNull(formSubmissions.readByDate)));
}
