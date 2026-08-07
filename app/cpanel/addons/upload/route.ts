import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import { MAX_ZIP_BYTES, uploadAddon, zipTooLargeMessage } from "NextPress/addons/managers/uploadManager";
import { logAddonAction } from "NextPress/addons/logAddonAction";
import { saveUploadBody } from "NextPress/addons/saveUploadBody";
import { addonTypes } from "NextPress/db/schema/addons";

// A route handler, not a server action: the action body limit is 10 MB. The body
// is the zip itself, not a form. ?type=plugin|theme and ?override=1 ride in the URL.

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

function reject(error: string, status: number): Response {
  return json({ ok: false, error }, status);
}

export async function POST(request: Request) {
  // Before the body is read, so a refused user costs the server nothing.
  const allowed = await canCurrentUserManageOptions();
  if (!allowed) return reject("Not found", 404);

  const params = new URL(request.url).searchParams;
  const type = addonTypes.find((known) => known === params.get("type"));
  if (!type) return reject("type must be plugin or theme", 400);
  if (!request.body) return reject("The request has no file", 400);

  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_ZIP_BYTES) return reject(zipTooLargeMessage, 413);

  const override = params.get("override") === "1";

  const folder = await mkdtemp(path.join(tmpdir(), "nextpress-addon-"));
  try {
    const file = path.join(folder, "upload.zip");

    const stored = await saveUploadBody(request.body, file, MAX_ZIP_BYTES);
    if (!stored) return reject(zipTooLargeMessage, 413);

    const result = await uploadAddon(type, file, { override });
    const name = result.ok ? result.addon.name : undefined;
    const error = result.ok ? undefined : result.error;
    await logAddonAction(override ? "upload (override)" : "upload", type, name, error);
    return json(result, result.ok ? 200 : 422);
  } catch (error) {
    console.error("[nextpress] addon upload failed", error);
    return reject("The upload failed. Try again.", 500);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
