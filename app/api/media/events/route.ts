import {
  canCurrentUserListMedia,
  canCurrentUserManageMedia,
} from "NextPress/guards/mediaGuards";
import { findFileUploadsByIds, findMediaOfUpload, type FileUpload } from "NextPress/db/queries/fileUploads";
import { isUploadId } from "NextPress/media/uploadResult";
import {
  findMediaById,
  toMediaListItem,
  type MediaListItem,
} from "NextPress/db/queries/media";
import { waitForUploadConfirmation } from "NextPress/uploads/uploadConfirmationCache";
import { refuse, uploadEventStream, type SendEvent } from "NextPress/uploads/uploadEventStream";

// Where the browser learns that an upload it PUT has been verified. The record
// moves on the result endpoint's request, which the workers reach on their own
// schedule, so there is nothing for the uploading request itself to wait on.
//
// One stream per view rather than one per upload: a browser caps concurrent
// connections per origin, and a queue of forty files would otherwise exhaust it.

// Streaming: the response is open for as long as something is still settling.
export const dynamic = "force-dynamic";

async function canManageUpload(upload: FileUpload): Promise<boolean> {
  const entry = await findMediaOfUpload(upload);
  return canCurrentUserManageMedia(entry);
}

async function manageableUploads(uploads: FileUpload[]): Promise<FileUpload[]> {
  const allowed = await Promise.all(uploads.map(canManageUpload));
  return uploads.filter((_upload, index) => allowed[index]);
}

export async function GET(request: Request): Promise<Response> {
  if (!(await canCurrentUserListMedia())) return refuse();

  const asked = new URL(request.url).searchParams.get("ids") ?? "";

  const ids = [...new Set(asked.split(",").filter(isUploadId))];

  if (ids.length === 0) return refuse();

  // Checked per file, not once: listing media is not permission to watch someone
  // else's upload, and the id came from the client.
  const watching = await manageableUploads(await findFileUploadsByIds(ids));

  if (watching.length === 0) return refuse();

  const watchers = watching.map((upload) => (send: SendEvent) => watchUpload(upload, send, request.signal));
  return uploadEventStream(request, watchers);
}

async function watchUpload({ id: uploadId, mediaId }: FileUpload, send: SendEvent, signal: AbortSignal): Promise<void> {
  const outcome = await waitForUploadConfirmation(uploadId);
  if (signal.aborted) return;

  if (outcome.status === "ready") {
    const item = mediaId === null ? undefined : await readListItem(mediaId);
    // Ready with no record means it was deleted between the verdict and
    // this read, which the client handles as any other disappearance.
    if (item) send("ready", { uploadId, item });
    return;
  }

  if (outcome.status === "failed") {
    send("failed", { uploadId, reason: outcome.reason });
  }

  // `pending` sends nothing: nothing was decided, the sweep still owns
  // the upload, and the client's own deadline is what reports that.
}

async function readListItem(mediaId: number): Promise<MediaListItem | undefined> {
  const entry = await findMediaById(mediaId);
  return entry ? toMediaListItem(entry) : undefined;
}
