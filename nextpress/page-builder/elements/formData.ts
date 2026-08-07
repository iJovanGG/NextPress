import type { CoreDataLoader } from "NextPress/page-builder/registry/types";
import type { FormOptions } from "NextPress/forms/shared/formOptions";
import { selectedFormId, type DisplayedForm, type DisplayedFormOptions } from "./form";

function displayedOptions(options: FormOptions): DisplayedFormOptions {
  const { type, targetUrl, prepareUrl, successText, sendAgain, sendAgainLabel, botDetection } = options;
  return { type, targetUrl, prepareUrl, successText, sendAgain, sendAgainLabel, botDetection };
}

export const loadFormData: CoreDataLoader = async ({ settings }): Promise<DisplayedForm | null> => {
  const id = selectedFormId(settings);
  if (id === undefined) return null;

  // Imported here, not at the top: the database client throws at import without a connection string.
  const { loadForm } = await import("NextPress/forms/server/formCache");
  const form = await loadForm(id);
  if (!form) return null;

  const { submitLabel, fields, options } = form;
  return { id, submitLabel, fields, options: displayedOptions(options) };
};
