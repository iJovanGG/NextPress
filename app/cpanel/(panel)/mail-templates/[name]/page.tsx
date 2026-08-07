import { notFound } from "next/navigation";
import { canCurrentUserManageMailTemplates } from "NextPress/guards/sectionGuards";
import { getMailTemplate } from "NextPress/mail/mailCache";
import MailTemplateForm from "./MailTemplateForm";
import AdminPage from "NextPress/cpanel-components/AdminPage";

// Mail names hold a colon, which a link encodes.
function mailName(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    return param;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  const template = await getMailTemplate(mailName((await params).name));
  return { title: template ? `${template.label} mail` : "Admin" };
}

export default async function MailTemplatePage({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  // notFound, not a 403: a screen you cannot reach should not confirm it
  // exists. The menu filters on the same capability.
  if (!(await canCurrentUserManageMailTemplates())) notFound();

  const template = await getMailTemplate(mailName((await params).name));
  if (!template) notFound();

  return (
    <AdminPage
      back={{ href: "/cpanel/mail-templates", label: "Mail templates" }}
      title={template.label}
      description={`${template.name} · from ${template.owner}`}
    >
      <MailTemplateForm initial={template} />
    </AdminPage>
  );
}
