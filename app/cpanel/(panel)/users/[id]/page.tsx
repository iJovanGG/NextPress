import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getSessionCookie } from "better-auth/cookies";
import { canCurrentUserEditUserProfile } from "NextPress/guards/userGuards";
import { findUserById } from "NextPress/db/queries/users";
import {
  findSessionIdByToken,
  listSessionsForUser,
} from "NextPress/db/queries/sessions";
import { formatDateTime } from "NextPress/helpers/format";
import EditUserForms from "./EditUserForms";
import UserSessions from "./UserSessions";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export default async function EditUserPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const subject = await findUserById(id);

  const access = await canCurrentUserEditUserProfile(subject);
  if (!access || !subject) notFound();

  const roles = nextpressRegistries.roles.list();
  const roleIsActive = nextpressRegistries.roles.isActive(subject.roleName);
  const roleLabel =
    roles.find((role) => role.name === subject.roleName)?.label ??
    subject.roleName;

  const sessions = await listSessionsForUser(id);

  // The cookie is `token.signature`; the session holds the bare token. Read here so
  // the token itself never reaches the client.
  const cookie = getSessionCookie(await headers());
  const currentSessionId = cookie
    ? await findSessionIdByToken(cookie.split(".")[0])
    : undefined;

  return (
    <AdminPage
      back={{ href: "/cpanel/users", label: "Users" }}
      title={subject.name}
      description={
        <>
          {roleLabel} &middot; registered {formatDateTime(subject.createdAt)}
        </>
      }
    >
      <EditUserForms
        userId={subject.id}
        name={subject.name}
        email={subject.email}
        passwordNeedsCurrent={!access.canEditPasswordNoConfirmation}
        roleName={subject.roleName}
        roles={access.canPromote ? roles : undefined}
        roleIsActive={roleIsActive}
      />

      <div className="mt-8">
        <UserSessions
          userId={subject.id}
          sessions={sessions}
          currentSessionId={currentSessionId}
        />
      </div>
    </AdminPage>
  );
}
