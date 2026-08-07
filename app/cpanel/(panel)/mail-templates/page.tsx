import { notFound } from "next/navigation";
import { canCurrentUserManageMailTemplates } from "NextPress/guards/sectionGuards";
import { findMailTemplates } from "NextPress/db/queries/mailTemplates";
import { resolveMailTemplate } from "NextPress/mail/resolveMailTemplate";
import MailTemplatesTable, { type MailTemplateRow } from "./MailTemplatesTable";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export default async function MailTemplatesPage() {
  // notFound, not a 403: a screen you cannot reach should not confirm it
  // exists. The menu filters on the same capability.
  if (!(await canCurrentUserManageMailTemplates())) notFound();

  // The registry decides what exists; the table adds the edited copies.
  const declarations = nextpressRegistries.mail.values();
  const editedByName = new Map(
    (await findMailTemplates(declarations.map((declaration) => declaration.name))).map(
      (edited) => [edited.name, edited]
    )
  );

  const rows: MailTemplateRow[] = declarations
    .map((declaration) => resolveMailTemplate(declaration, editedByName.get(declaration.name)))
    .map(({ name, owner, label, description, edited }) => ({
      name,
      owner,
      label,
      description,
      edited,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <AdminPage
      title="Mail templates"
      description={`${rows.length} mail${rows.length === 1 ? "" : "s"} the site can send.`}
    >
      <MailTemplatesTable rows={rows} />
    </AdminPage>
  );
}
