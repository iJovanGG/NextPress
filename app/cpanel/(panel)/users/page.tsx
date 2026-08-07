import { notFound } from "next/navigation";
import { canCurrentUserListUsers } from "NextPress/guards/userGuards";
import { listUsersPaged } from "NextPress/db/queries/users";
import UsersTable from "./UsersTable";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { PrimaryAdminLink } from "NextPress/cpanel-components/AdminButton";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const PER_PAGE = 20;

export default async function UsersPage() {
  // notFound, not a 403: a screen you cannot reach should not confirm it exists.
  const access = await canCurrentUserListUsers();
  if (!access) notFound();

  // The unfiltered first page, matching the table's defaults -- AdminTable
  // drops these users the moment the URL asks for anything else.
  const { rows, total } = await listUsersPaged({
    sortKey: "createdAt",
    sortDirection: "desc",
    page: 1,
    perPage: PER_PAGE,
  });

  const roles = nextpressRegistries.roles.list().map((role) => ({
    value: role.name,
    label: role.label,
  }));

  return (
    <AdminPage
      title="Users"
      description={`${total} registered.`}
      actions={
        access.canCreate && <PrimaryAdminLink href="/cpanel/users/new">Add New</PrimaryAdminLink>
      }
    >
      <UsersTable
        initialData={{ rows, total }}
        roles={roles}
        canEdit={access.canEdit}
        canDelete={access.canDelete}
      />
    </AdminPage>
  );
}
