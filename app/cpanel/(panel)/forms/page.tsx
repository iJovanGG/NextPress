import { notFound } from "next/navigation";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { listForms } from "NextPress/db/queries/forms";
import { canCurrentUserManageForms } from "NextPress/guards/sectionGuards";
import FormsTable from "./FormsTable";

function countText(count: number): string {
  if (count === 1) return "1 form.";
  return `${count} forms.`;
}

export default async function FormsPage() {
  // notFound, not a 403: a screen you cannot reach should not confirm it
  // exists. The menu filters on the same capability.
  if (!(await canCurrentUserManageForms())) notFound();

  const forms = await listForms();
  const items = forms.map(({ id, title }) => ({ id, title }));

  return (
    <AdminPage
      title="Forms"
      description={countText(items.length)}
    >
      <FormsTable items={items} />
    </AdminPage>
  );
}
