import { notFound } from "next/navigation";
import { ADMIN_ROLE } from "NextPress/authorization/capabilityKeys";
import { getCurrentUserRole } from "NextPress/authorization/roles";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { canCurrentUserManageRolePageElementPermissions } from "NextPress/guards/sectionGuards";
import { elementPermissionEntries } from "NextPress/authorization/elementPermissionEntries";
import { listElementRoleOverrides } from "NextPress/db/queries/pageElementRolePermissions";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import PermissionsForm from "./PermissionsForm";

const TITLE = "Role element permissions";

export const metadata = { title: TITLE };

export default async function RoleElementPermissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string | string[] }>;
}) {
  // notFound, not a 403: a screen you cannot reach should not confirm it
  // exists. The menu filters on the same capability.
  if (!(await canCurrentUserManageRolePageElementPermissions())) notFound();

  const ownRole = await getCurrentUserRole();
  const roles = nextpressRegistries.roles
    .list()
    .filter((role) => role.name !== ADMIN_ROLE && role.name !== ownRole);

  const { role } = await searchParams;
  const selected = roles.find((candidate) => candidate.name === role) ?? roles[0];

  // Read from the table, not the registry cache, so the screen shows what is stored.
  const entries = selected ? elementPermissionEntries(selected.name, await listElementRoleOverrides()) : [];

  return (
    <AdminPage
      title={TITLE}
      description="Which page elements the builder offers to a role. The admin role can always place every element."
    >
      {selected ? (
        <PermissionsForm key={selected.name} roles={roles} selected={selected.name} entries={entries} />
      ) : (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          There is no other role to configure.
        </p>
      )}
    </AdminPage>
  );
}
