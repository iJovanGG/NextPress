import { deleteFormById } from "NextPress/db/queries/forms";
import { deleteMailTemplates } from "NextPress/db/queries/mailTemplates";
import { formTransaction } from "./formChanges";
import { recordUploadSweepWake, wakeUploadSweep } from "NextPress/uploads/uploadSweepWake";
import { formMailNames } from "../shared/formMailNames";

// The form's mail edits go with it, so no copy is left under an id that no form uses again.
// The cascade marks the uploads of its submissions, and only the upload sweep removes them.
export async function deleteForm(id: number): Promise<void> {
  const deleted = await formTransaction(async (tx) => {
    const form = await deleteFormById(id, tx);
    if (!form) return form;

    await deleteMailTemplates(formMailNames(id), tx);
    await recordUploadSweepWake(tx);
    return form;
  });

  if (deleted) wakeUploadSweep();
}
