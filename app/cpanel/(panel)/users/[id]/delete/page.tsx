import { notFound } from "next/navigation";
import { canCurrentUserDeleteUser } from "NextPress/guards/userGuards";
import { findUserById, listUsersPaged } from "NextPress/db/queries/users";
import DeleteUserForm from "./DeleteUserForm";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import AdminCard from "NextPress/cpanel-components/AdminCard";

export default async function DeleteUserPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const subject = await findUserById(id);

  const access = await canCurrentUserDeleteUser(subject);
  if (!access || !subject) notFound();

  // Everyone else, so the pages and media have somewhere to go.
  const { rows } = await listUsersPaged({ perPage: 100 });
  const inheritors = rows
    .filter((candidate) => candidate.id !== id)
    .map((candidate) => ({
      value: candidate.id,
      label: `${candidate.name} (${candidate.email})`,
    }));

  return (
    <AdminPage back={{ href: "/cpanel/users", label: "Users" }} title={`Delete ${subject.name}`}>
      {access.canDelete ? (
        <AdminCard className="max-w-2xl">
          <DeleteUserForm
            userId={id}
            userName={subject.name}
            inheritors={inheritors}
          />
        </AdminCard>
      ) : (
        <ErrorAlert className="max-w-lg">{access.refusalMessage}</ErrorAlert>
      )}
    </AdminPage>
  );
}
