import { notFound } from "next/navigation";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { findForm } from "NextPress/db/queries/forms";
import { listSubmissionsOf } from "NextPress/forms/server/listSubmissions";
import { canCurrentUserManageForms } from "NextPress/guards/sectionGuards";
import SubmissionsTable, { SUBMISSIONS_PER_PAGE } from "./SubmissionsTable";

function countText(count: number): string {
  if (count === 1) return "1 submission.";
  return `${count} submissions.`;
}

export default async function FormSubmissionsPage({ params }: { params: Promise<{ id: string }> }) {
  // notFound, not a 403: a screen you cannot reach should not confirm it exists.
  if (!(await canCurrentUserManageForms())) notFound();

  const id = Number((await params).id);
  const form = Number.isInteger(id) ? await findForm(id) : undefined;
  if (!form) notFound();

  const { submissions, total } = await listSubmissionsOf(form.id, 1, SUBMISSIONS_PER_PAGE);

  return (
    <AdminPage title={`Submissions: ${form.title}`} description={countText(total)}>
      <SubmissionsTable
        formId={id}
        formName={form.title}
        initialData={{ rows: submissions, total }}
      />
    </AdminPage>
  );
}
