import { notFound } from "next/navigation";
import { findForm } from "NextPress/db/queries/forms";
import FormBuilder from "NextPress/forms/client/builder/FormBuilder";
import { botDetectionSiteKey } from "NextPress/forms/server/botDetection";
import { canCurrentUserManageForms } from "NextPress/guards/sectionGuards";
import { saveFormAction } from "../../../(panel)/forms/actions";

export default async function FormBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  // notFound, not a 403: a screen you cannot reach should not confirm it exists.
  if (!(await canCurrentUserManageForms())) notFound();

  const id = Number((await params).id);
  const form = Number.isInteger(id) ? await findForm(id) : undefined;
  if (!form) notFound();

  const { title, name, submitLabel, fields, options } = form;

  return (
    <FormBuilder
      key={form.id}
      form={{ id, title, name, submitLabel, fields, options }}
      save={saveFormAction}
      botDetectionAvailable={botDetectionSiteKey() !== undefined}
    />
  );
}
