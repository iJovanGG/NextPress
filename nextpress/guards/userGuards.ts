import { currentUser } from "NextPress/authentication/currentUser";
import { currentUserCan } from "NextPress/authorization/capabilities";
import {
  ADMIN_ROLE,
  CoreCapabilities,
} from "NextPress/authorization/capabilityKeys";
import { countUsersWithRole } from "NextPress/db/queries/users";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface UserSubject {
  id: string;
  roleName: string;
}

// Any write targeting an admin needs the actor to be one too.
function subjectWritable(actorRole: string | undefined, subjectRole: string) {
  return subjectRole !== ADMIN_ROLE || actorRole === ADMIN_ROLE;
}

export interface UsersListAccess {
  // Creating assigns a role, so "Add New" needs promote_users too.
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export async function canCurrentUserListUsers(): Promise<
  UsersListAccess | undefined
> {
  const viewer = await currentUser();
  if (!viewer) return undefined;

  const can = (capability: string) => nextpressRegistries.roles.can(viewer.userRole, capability);
  if (!can(CoreCapabilities.ListUsers)) return undefined;

  return {
    canCreate:
      can(CoreCapabilities.CreateUsers) && can(CoreCapabilities.PromoteUsers),
    canEdit: can(CoreCapabilities.EditUsers),
    canDelete: can(CoreCapabilities.DeleteUsers),
  };
}

// No subject: there is no record yet, so a boolean says everything.
export async function canCurrentUserCreateUser(): Promise<boolean> {
  return currentUserCan(
    CoreCapabilities.CreateUsers,
    CoreCapabilities.PromoteUsers
  );
}

export interface UserEditAccess {
  // Name and email. Your own need no capability.
  canEditInfo: boolean;
  canEditPassword: boolean;
  // The current-password check guards an unattended session, which does not
  // apply to editing someone else.
  canEditPasswordNoConfirmation: boolean;
  canPromote: boolean;
}

export async function canCurrentUserEditUserProfile(
  subject: UserSubject | undefined
): Promise<UserEditAccess | undefined> {
  if (!subject) return undefined;

  const viewer = await currentUser();
  if (!viewer) return undefined;

  const isSelf = viewer.userId === subject.id;
  if (!isSelf && !nextpressRegistries.roles.can(viewer.userRole, CoreCapabilities.EditUsers)) {
    return undefined;
  }

  return {
    canEditInfo: true,
    canEditPassword: true,
    canEditPasswordNoConfirmation: !isSelf,
    canPromote:
      nextpressRegistries.roles.can(viewer.userRole, CoreCapabilities.PromoteUsers) &&
      subjectWritable(viewer.userRole, subject.roleName),
  };
}

export async function canCurrentUserEndUserSession(
  subject: UserSubject | undefined
): Promise<UserEditAccess | undefined> {
  return canCurrentUserEditUserProfile(subject);
}

export async function canCurrentUserPromoteUser(
  subject: UserSubject | undefined
): Promise<true | undefined> {
  if (!subject) return undefined;

  const viewer = await currentUser();
  if (!viewer) return undefined;

  if (!nextpressRegistries.roles.can(viewer.userRole, CoreCapabilities.PromoteUsers)) return undefined;
  if (!subjectWritable(viewer.userRole, subject.roleName)) return undefined;

  return true;
}

// Holding delete_users is what makes the screen exist; which subject you may
// delete is a separate question with its own message. So the capability gates
// the guard, and a refused subject comes back granted with the reason.
export type UserDeleteRefusal = "admin-subject" | "last-admin";

export const USER_DELETE_REFUSAL_MESSAGE: Record<UserDeleteRefusal, string> = {
  "admin-subject": "Only an administrator can delete an administrator.",
  "last-admin": "The last administrator cannot be deleted.",
};

export interface UserDeleteAccess {
  canDelete: boolean;
  // Both set exactly when canDelete is false.
  refusal?: UserDeleteRefusal;
  refusalMessage?: string;
}

export async function canCurrentUserDeleteUser(
  subject: UserSubject | undefined
): Promise<UserDeleteAccess | undefined> {
  if (!subject) return undefined;

  const viewer = await currentUser();
  if (!viewer) return undefined;

  if (!nextpressRegistries.roles.can(viewer.userRole, CoreCapabilities.DeleteUsers)) return undefined;

  const refuse = (refusal: UserDeleteRefusal): UserDeleteAccess => ({
    canDelete: false,
    refusal,
    refusalMessage: USER_DELETE_REFUSAL_MESSAGE[refusal],
  });

  if (!subjectWritable(viewer.userRole, subject.roleName)) {
    return refuse("admin-subject");
  }

  // A site with no admin has no way back into the roles screen. Counted only
  // for an admin subject, so the ordinary case reads no extra record.
  if (
    subject.roleName === ADMIN_ROLE &&
    (await countUsersWithRole(ADMIN_ROLE)) <= 1
  ) {
    return refuse("last-admin");
  }

  return { canDelete: true };
}
