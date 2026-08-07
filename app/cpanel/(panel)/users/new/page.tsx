import { notFound } from "next/navigation";
import { canCurrentUserCreateUser } from "NextPress/guards/userGuards";
import NewUserForm from "./NewUserForm";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import AdminCard from "NextPress/cpanel-components/AdminCard";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export default async function NewUserPage() {
  if (!(await canCurrentUserCreateUser())) notFound();

  const roles = nextpressRegistries.roles.list().map((role) => ({
    value: role.name,
    label: role.label,
  }));

  return (
    <AdminPage back={{ href: "/cpanel/users", label: "Users" }} title="Add New User">
      <AdminCard className="max-w-2xl">
        <NewUserForm roles={roles} />
      </AdminCard>
    </AdminPage>
  );
}
