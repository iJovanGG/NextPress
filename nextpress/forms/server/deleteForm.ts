import { deleteFormById } from "NextPress/db/queries/forms";
import { deleteMailTemplates } from "NextPress/db/queries/mailTemplates";
import { formTransaction } from "./formChanges";
import { formMailNames } from "../shared/formMailNames";

// The form's mail edits go with it, so no copy is left under an id that no form uses again.
export async function deleteForm(id: number): Promise<void> {
  await formTransaction(async (tx) => {
    const form = await deleteFormById(id, tx);
    if (form) await deleteMailTemplates(formMailNames(id), tx);
    return form;
  });
}
