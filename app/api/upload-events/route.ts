import { findFileUploadsByIds, type FileUpload } from "NextPress/db/queries/fileUploads";
import { isUploadId } from "NextPress/media/uploadResult";
import { waitForUploadConfirmation } from "NextPress/uploads/uploadConfirmationCache";
import { refuse, uploadEventStream, type SendEvent } from "NextPress/uploads/uploadEventStream";

// The verdicts of any uploads, with no login. The random upload id is the proof of
// access, so an event carries the id and the status only.

export const dynamic = "force-dynamic";

const MAX_IDS = 50;

async function watchUpload(upload: FileUpload, send: SendEvent): Promise<void> {
  const uploadId = upload.id;
  // A verdict older than the cache entry is still in the database.
  if (upload.status === "ready" || upload.status === "committed") return send("ready", { uploadId });
  if (upload.status === "failed") return send("failed", { uploadId, reason: "The upload could not be verified." });

  const outcome = await waitForUploadConfirmation(uploadId);
  if (outcome.status === "ready") send("ready", { uploadId });
  if (outcome.status === "failed") send("failed", { uploadId, reason: outcome.reason });
}

export async function GET(request: Request): Promise<Response> {
  const asked = new URL(request.url).searchParams.get("ids") ?? "";
  const ids = [...new Set(asked.split(",").filter(isUploadId))].slice(0, MAX_IDS);

  // Only known ids reach the cache, so random ids cannot fill it.
  const uploads = await findFileUploadsByIds(ids);
  if (uploads.length === 0) return refuse();

  const watchers = uploads.map((upload) => (send: SendEvent) => watchUpload(upload, send));
  return uploadEventStream(request, watchers);
}
