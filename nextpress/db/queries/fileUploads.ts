import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { isUuid } from "NextPress/components/input-controls/basicValidators";
import { recordUploadSweepWake, wakeUploadSweep } from "NextPress/uploads/uploadSweepWake";
import { db, type DbExecutor } from "NextPress/db/client";
import {
  createPendingMedia,
  findMediaById,
  type MediaEntry,
  type PendingMediaInput,
} from "NextPress/db/queries/media";
import {
  fileUploads,
  type FileUploadStatus,
  type FileUploadVisibility,
  type PendingFileData,
  type UploadFileData,
} from "NextPress/db/schema/fileUploads";

export interface FileUpload {
  id: string;
  mediaId: number | null;
  key: string;
  scope: string | null;
  status: FileUploadStatus;
  visibility: FileUploadVisibility;
  uploadType: string;
  validUntil: Date | null;
  fileData: PendingFileData | UploadFileData | null;
}

const FILE_UPLOAD_COLUMNS = {
  id: fileUploads.id,
  mediaId: fileUploads.mediaId,
  key: fileUploads.key,
  scope: fileUploads.scope,
  status: fileUploads.status,
  visibility: fileUploads.visibility,
  uploadType: fileUploads.uploadType,
  validUntil: fileUploads.validUntil,
  fileData: fileUploads.fileData,
};

// Both records exist before the URL is signed, or neither does.
export async function createMediaUpload(input: PendingMediaInput): Promise<{
  mediaId: number;
  uploadId: string;
}> {
  const created = await db.transaction(async (tx) => {
    const mediaId = await createPendingMedia(input, tx);
    const [saved] = await tx
      .insert(fileUploads)
      .values({ mediaId, key: input.key, uploadType: "media", visibility: "public" })
      .returning({ id: fileUploads.id });

    await recordUploadSweepWake(tx);
    return { mediaId, uploadId: saved.id };
  });

  wakeUploadSweep();
  return created;
}

export interface FileUploadInput {
  key: string;
  scope: string;
  name: string;
  validUntil: Date;
  uploadType: string;
  // Defaults to public.
  visibility?: FileUploadVisibility;
}

// An upload with no media record, which must be committed before `validUntil`.
export async function createFileUpload(input: FileUploadInput): Promise<string> {
  const uploadId = await db.transaction(async (tx) => {
    const [saved] = await tx
      .insert(fileUploads)
      .values({
        key: input.key,
        scope: input.scope,
        validUntil: input.validUntil,
        fileData: { name: input.name },
        uploadType: input.uploadType,
        visibility: input.visibility ?? "public",
      })
      .returning({ id: fileUploads.id });

    await recordUploadSweepWake(tx);
    return saved.id;
  });

  wakeUploadSweep();
  return uploadId;
}

// True while any upload still waits for a verdict, a commit or a removal. The statuses are literal
// so the planner can match the partial indexes.
export async function hasFileUploadWork(): Promise<boolean> {
  const [found] = await db.execute<{ found: boolean }>(sql`
    select (
      exists (select 1 from file_uploads where status = 'pending')
      or exists (select 1 from file_uploads where status = 'ready')
      or exists (select 1 from file_uploads where status = 'to_be_deleted')
    ) as found`);
  return found.found;
}

// Undefined for an upload with no media record.
export async function findMediaOfUpload(upload: FileUpload): Promise<MediaEntry | undefined> {
  if (upload.mediaId === null) return undefined;
  return findMediaById(upload.mediaId);
}

export async function findFileUploadById(uploadId: string): Promise<FileUpload | undefined> {
  const [found] = await db.select(FILE_UPLOAD_COLUMNS).from(fileUploads).where(eq(fileUploads.id, uploadId));
  return found;
}

export async function findFileUploadsByIds(uploadIds: string[]): Promise<FileUpload[]> {
  if (uploadIds.length === 0) return [];
  return db.select(FILE_UPLOAD_COLUMNS).from(fileUploads).where(inArray(fileUploads.id, uploadIds));
}

// Conditional on `pending`, so a repeated result changes nothing. False means
// the upload was already decided.
export async function settleFileUpload(
  uploadId: string,
  status: Exclude<FileUploadStatus, "pending">,
  executor: DbExecutor = db
): Promise<boolean> {
  const updated = await executor
    .update(fileUploads)
    .set({ status })
    .where(and(eq(fileUploads.id, uploadId), eq(fileUploads.status, "pending")))
    .returning({ id: fileUploads.id });

  return updated.length > 0;
}

export async function saveUploadFileData(
  uploadId: string,
  fileData: UploadFileData,
  executor: DbExecutor = db
): Promise<void> {
  await executor.update(fileUploads).set({ fileData }).where(eq(fileUploads.id, uploadId));
}

// Uploads that nothing ever reported on. One reaches this only when no
// verifier was handed it, because every verdict settles the upload itself.
//
// `status = 'pending'` is spelled literally so the planner can match
// file_uploads_pending_created_at_idx, which is partial on that predicate.
export async function findStrandedFileUploads(olderThan: Date, limit: number): Promise<FileUpload[]> {
  return db
    .select(FILE_UPLOAD_COLUMNS)
    .from(fileUploads)
    .where(and(eq(fileUploads.status, "pending"), lt(fileUploads.createdAt, olderThan)))
    .orderBy(asc(fileUploads.createdAt))
    .limit(limit);
}

// Holds the rows until `tx` ends, so the sweep cannot expire them between the
// check and the commit. An unknown id, or one that is not a uuid, is not in the result.
export async function lockFileUploadsForUpdate(uploadIds: string[], tx: DbExecutor): Promise<FileUpload[]> {
  const validIds = uploadIds.filter(isUuid);
  if (validIds.length === 0) return [];
  return tx.select(FILE_UPLOAD_COLUMNS).from(fileUploads).where(inArray(fileUploads.id, validIds)).for("update");
}

export interface CommittedFile {
  id: string;
  fileData: UploadFileData;
  visibility: FileUploadVisibility;
}

export interface UploadCommit {
  files: CommittedFile[];
  failedIds: string[];
}

// Commits only `ready` uploads of the scope before their deadline, by the database
// clock the sweep also uses, so exactly one of the two wins. The caller rolls back
// its transaction when any id failed.
export async function commitUploadedFiles(
  uploadIds: string[],
  scope: string,
  executor: DbExecutor = db
): Promise<UploadCommit> {
  if (uploadIds.length === 0) return { files: [], failedIds: [] };

  const committed = await executor
    .update(fileUploads)
    .set({ status: "committed" })
    .where(
      and(
        inArray(fileUploads.id, uploadIds),
        eq(fileUploads.scope, scope),
        eq(fileUploads.status, "ready"),
        sql`${fileUploads.validUntil} > now()`
      )
    )
    .returning({ id: fileUploads.id, fileData: fileUploads.fileData, visibility: fileUploads.visibility });

  // Only createFileUpload sets a scope, and the result route completes the file data on `ready`.
  const files = committed.map((upload) => ({
    id: upload.id,
    fileData: upload.fileData as UploadFileData,
    visibility: upload.visibility,
  }));
  const committedIds = new Set(files.map((file) => file.id));
  return { files, failedIds: uploadIds.filter((uploadId) => !committedIds.has(uploadId)) };
}

// The deadline is past by more than the grace, so a commit transaction that started
// before the deadline has finished first.
function isExpired(graceSeconds: number) {
  return sql`${fileUploads.validUntil} <= now() - make_interval(secs => ${graceSeconds})`;
}

// `ready` uploads that nobody committed before their deadline. `status = 'ready'`
// is literal so the planner can match the partial index.
export async function findExpiredFileUploads(graceSeconds: number, limit: number): Promise<FileUpload[]> {
  return db
    .select(FILE_UPLOAD_COLUMNS)
    .from(fileUploads)
    .where(and(eq(fileUploads.status, "ready"), isExpired(graceSeconds)))
    .orderBy(asc(fileUploads.validUntil))
    .limit(limit);
}

// Conditional on the deadline, so a commit that came first wins. False means
// the upload was committed or changed meanwhile.
export async function expireFileUpload(uploadId: string, graceSeconds: number): Promise<boolean> {
  const expired = await db
    .update(fileUploads)
    .set({ status: "failed" })
    .where(and(eq(fileUploads.id, uploadId), eq(fileUploads.status, "ready"), isExpired(graceSeconds)))
    .returning({ id: fileUploads.id });

  return expired.length > 0;
}

// Uploads that a submission delete marked, oldest first. `status = 'to_be_deleted'`
// is literal so the planner can match the partial index.
export async function findMarkedFileUploads(limit: number): Promise<FileUpload[]> {
  return db
    .select(FILE_UPLOAD_COLUMNS)
    .from(fileUploads)
    .where(eq(fileUploads.status, "to_be_deleted"))
    .orderBy(asc(fileUploads.createdAt))
    .limit(limit);
}

// Only a marked upload changes, so a second remover of the same upload changes nothing.
export async function markFileUploadDeleted(uploadId: string): Promise<void> {
  await db
    .update(fileUploads)
    .set({ status: "deleted" })
    .where(and(eq(fileUploads.id, uploadId), eq(fileUploads.status, "to_be_deleted")));
}
