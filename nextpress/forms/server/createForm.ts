import { insertForm, listFormNames } from "NextPress/db/queries/forms";
import { nameFromLabel, uniqueName } from "../shared/fieldNames";
import { formTransaction } from "./formChanges";
import { DEFAULT_FORM_OPTIONS } from "../shared/formOptions";
import type { SaveFormResult } from "../shared/saveFormTypes";

const DEFAULT_SUBMIT_LABEL = "Submit";

// An empty form from the forms list.
export async function createForm(title: unknown): Promise<SaveFormResult> {
  const trimmed = typeof title === "string" ? title.trim() : "";
  if (!trimmed) return { ok: false, error: "The title is required." };

  const taken = new Set(await listFormNames());
  const name = uniqueName(nameFromLabel(trimmed, "form"), taken);
  const values = { title: trimmed, name, submitLabel: DEFAULT_SUBMIT_LABEL, fields: [], options: DEFAULT_FORM_OPTIONS };

  const created = await formTransaction((tx) => insertForm(values, tx));
  return { ok: true, form: created };
}
