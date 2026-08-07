import {
  convertImagesToWebp,
  MAX_SOURCE_BYTES,
  SHRINKABLE_TYPES,
} from "NextPress/media/uploadFlags";
import { limitLabel, maxBytesFor } from "NextPress/media/uploadPolicy";
import type {
  PreprocessRequest,
  PreprocessResponse,
  PreprocessedFile,
} from "./worker/preprocess.worker";
import type { PendingPhase } from "./types";

const canShrink = () => typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";

// The shrunk image, or null when the original is within the byte cap and the full size.
function preprocess(file: File, maxBytes: number): Promise<PreprocessedFile | null> {
  return new Promise((resolve, reject) => {
    const failed = (reason: string) =>
      reject(new Error(`Could not process ${file.name}: ${reason}`));

    let worker: Worker;

    try {
      worker = new Worker(
        new URL("./worker/preprocess.worker.ts", import.meta.url),
        { type: "module" }
      );
    } catch {
      failed("the image worker would not start");
      return;
    }

    worker.onmessage = (event: MessageEvent<PreprocessResponse>) => {
      worker.terminate();

      if (event.data.ok) resolve(event.data.file);
      else failed(event.data.reason);
    };

    worker.onerror = () => {
      worker.terminate();
      failed("the image worker failed");
    };

    const request: PreprocessRequest = {
      file,
      convertToWebp: convertImagesToWebp,
      maxBytes,
    };
    worker.postMessage(request);
  });
}

// A server action rejects the same opaque way a fetch does when the request
// never lands, so the reason has to be supplied here.
async function reachServer<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch {
    throw new Error("Could not reach the server. Check your connection.");
  }
}

async function put(
  url: string,
  body: Blob,
  headers: Record<string, string>
): Promise<void> {
  let response: Response;

  try {
    response = await fetch(url, {
      method: "PUT",
      body,
      // Exactly what was signed, supplied by the server: anything missing or
      // altered here is a signature mismatch rather than a bad upload.
      headers,
    });
  } catch {
    // fetch rejects rather than resolving when the request never completed, and
    // the browser will not say whether that was CORS, DNS or a dead connection.
    throw new Error("Could not reach storage. Check your connection.");
  }

  if (!response.ok) throw new Error(`Upload failed (${response.status}).`);
}

export interface UploadTicketResponse {
  ok: boolean;
  ticket?: { uploadId: string; uploadUrl: string; headers: Record<string, string> };
  rejected?: string;
}

// The verdict is no longer awaited here: the record settles on the result
// endpoint's request, and the stream is what carries that back.
export async function uploadFile(
  file: File,
  requestUpload: (input: {
    filename: string;
    contentType: string;
    size: number;
  }) => Promise<UploadTicketResponse>,
  report: (phase: PendingPhase, uploadId?: string) => void
): Promise<void> {
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error(
      `${file.name} is larger than ${MAX_SOURCE_BYTES / (1024 * 1024)}MB.`
    );
  }

  report("preparing");

  // The original goes up as it is when it is within its byte cap and the full size.
  // An image over either is shrunk to the full size. A browser without the worker
  // still uploads a file within its byte cap, at its own size.
  const maxBytes = maxBytesFor(file.type);
  const fits = file.size <= maxBytes;
  const shrinkable = SHRINKABLE_TYPES.has(file.type);
  let body: Blob = file;

  if (!fits && !shrinkable) {
    throw new Error(`${file.name} is larger than ${limitLabel(maxBytes)}.`);
  }
  if (!fits && !canShrink()) {
    throw new Error(`${file.name} is too large, and this browser cannot shrink it.`);
  }
  if (shrinkable && canShrink()) {
    body = (await preprocess(file, maxBytes))?.blob ?? file;
  }

  const result = await reachServer(() =>
    requestUpload({
      filename: file.name,
      contentType: body.type,
      size: body.size,
    })
  );

  // Rejected before anything was signed, so there is no record and no object.
  if (!result.ok || !result.ticket) {
    throw new Error(result.rejected ?? "Upload was refused.");
  }

  // The id is reported before the PUT so the tile can be matched to the stream
  // even if the upload itself then fails.
  report("uploading", result.ticket.uploadId);
  await put(result.ticket.uploadUrl, body, result.ticket.headers);

  // The record is still pending here: the workers move it, and the event stream is
  // what reports the verdict.
  report("verifying", result.ticket.uploadId);
}
