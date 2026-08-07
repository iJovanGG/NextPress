import { timingSafeEqual } from "node:crypto";
import { db } from "NextPress/db/client";
import {
  findFileUploadById,
  findMediaOfUpload,
  saveUploadFileData,
  settleFileUpload,
} from "NextPress/db/queries/fileUploads";
import { completeMediaUpload, failMediaUpload } from "NextPress/db/queries/media";
import {
  settleUploadConfirmation,
  type ConfirmationOutcome,
} from "NextPress/uploads/uploadConfirmationCache";
import { recordUploadConfirmation } from "NextPress/uploads/uploadConfirmationNotify";
import { filenameForType, prefixOf } from "NextPress/media/uploadPolicy";
import {
  fileDataFor,
  isUploadId,
  parseUploadResult,
  variantsFor,
} from "NextPress/media/uploadResult";

// Where a verifier reports what it found -- the only thing that moves a record off
// `pending`, since the app never reads the uploaded bytes. Every refusal before
// the secret returns the same 404, so the path looks unmounted.

const SECRET_HEADER = "x-nextpress-upload-secret";

// Length first: timingSafeEqual throws on a mismatch, and a secret's length is
// not what needs hiding.
function secretMatches(sent: string, expected: string): boolean {
  const a = Buffer.from(sent);
  const b = Buffer.from(expected);

  return a.length === b.length && timingSafeEqual(a, b);
}

function refuse(reason: string): Response {
  console.warn(`[nextpress] upload result refused: ${reason}`);
  return Response.json({ error: "not found" }, { status: 404 });
}

// The 422 tells the worker to stop retrying; why is for the log alone.
function reject(reason: string): Response {
  console.warn(`[nextpress] upload result rejected: ${reason}`);
  return Response.json({ ok: false }, { status: 422 });
}

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.NEXTPRESS_MEDIA_SECRET ?? "";

  // An endpoint deployed before its secret must not be the one moment anyone
  // can write to the media table.
  if (!expected) return refuse("no secret is configured");

  const sent = request.headers.get(SECRET_HEADER) ?? "";
  if (!secretMatches(sent, expected)) {
    return refuse(sent ? "the secret did not match" : "no secret was sent");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse("the body was not json");
  }

  const uploadId = (body as { uploadId?: unknown })?.uploadId;
  if (!isUploadId(uploadId)) return refuse("no uploadId");

  const upload = await findFileUploadById(uploadId);
  if (!upload) return refuse(`no upload ${uploadId}`);

  const entry = await findMediaOfUpload(upload);

  // From the upload, never the payload: it is what stops a caller pointing one
  // upload at another's objects.
  const prefix = prefixOf(upload.key);

  const parsed = parseUploadResult(body, prefix);
  if (!parsed.ok) return reject(parsed.reason);

  // The objects are already gone -- the verifier deletes its own before
  // reporting, so a failure racing a success cannot strip a ready record's bytes.
  if (parsed.payload.status === "failed") {
    const outcome: ConfirmationOutcome = {
      status: "failed",
      reason: parsed.payload.reason ?? "The upload could not be verified.",
    };
    // A late failure after a verdict changes nothing and tells nobody.
    const failed = await db.transaction(async (tx) => {
      if (!(await settleFileUpload(uploadId, "failed", tx))) return false;

      if (upload.mediaId !== null) await failMediaUpload(upload.mediaId, tx);
      await recordUploadConfirmation(tx, uploadId, outcome);
      return true;
    });
    // After the commit: waking a waiter earlier has it read the record as pending.
    if (failed) settleUploadConfirmation(uploadId, outcome);

    return Response.json({ ok: true }, { status: 200 });
  }

  // False means the upload had already settled: queues are at-least-once, so a
  // repeated delivery is expected rather than a failure.
  const ready = parsed.payload;
  const written = await db.transaction(async (tx) => {
    const settled = await settleFileUpload(uploadId, "ready", tx);
    if (settled && entry) {
      await completeMediaUpload(
        entry.id,
        {
          key: ready.key,
          mimeType: ready.mimeType,
          size: ready.size,
          width: ready.width,
          height: ready.height,
          // Renamed from what the verifier sniffed, not from what the client claimed.
          filename: filenameForType(entry.filename, ready.mimeType),
          variants: variantsFor(ready.variants ?? []),
        },
        tx
      );
    }
    if (settled && upload.mediaId === null && upload.fileData) {
      await saveUploadFileData(uploadId, fileDataFor(upload.fileData.name, ready), tx);
    }
    await recordUploadConfirmation(tx, uploadId, { status: "ready" });
    return settled;
  });

  // Settled even on a redelivery: the upload is ready either way, and a waiter
  // that arrived after the first delivery has nothing else to wake it.
  settleUploadConfirmation(uploadId, { status: "ready" });

  // A steady stream of these means something is redelivering results nobody
  // needs, which the 200 hides from the caller.
  if (!written) {
    console.warn(`[nextpress] upload result for ${uploadId} had already settled`);
  }

  return Response.json({ ok: true, applied: written }, { status: 200 });
}
