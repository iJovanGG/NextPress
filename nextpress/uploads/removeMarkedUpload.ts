import { markFileUploadDeleted } from "NextPress/db/queries/fileUploads";
import type { MarkedUpload } from "NextPress/db/queries/formSubmissions";
import { deleteUploadFolder } from "NextPress/media/storage";
import { prefixOf } from "NextPress/media/uploadPolicy";

// Files first: a crash between the two leaves the upload marked, so a later call tries again.
// A folder that is already gone deletes nothing. A storage error throws and leaves the mark.
export async function removeMarkedUpload(upload: MarkedUpload): Promise<void> {
  await deleteUploadFolder(prefixOf(upload.key), upload.visibility);
  await markFileUploadDeleted(upload.id);
}

// An upload that fails stays marked, and the next upload sweep tries it again.
export async function removeMarkedUploads(uploads: MarkedUpload[]): Promise<void> {
  for (const upload of uploads) {
    try {
      await removeMarkedUpload(upload);
    } catch (cause) {
      console.error(`[nextpress] uploads: ${upload.id} stays marked for the sweep`, cause);
    }
  }
}
