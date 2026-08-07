"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import {
  invalidateSessionByToken,
  invalidateUserSessions,
} from "NextPress/authentication/sessionCache";
import { ADMIN_ROLE } from "NextPress/authorization/capabilityKeys";
import {
  canCurrentUserCreateUser,
  canCurrentUserDeleteUser,
  canCurrentUserEditUserProfile,
  canCurrentUserEndUserSession,
  canCurrentUserListUsers,
  canCurrentUserPromoteUser,
} from "NextPress/guards/userGuards";
import {
  countUsersWithRole,
  deleteUserReassigning,
  findCredentialAccount,
  findUserByEmail,
  findUserById,
  insertUserWithPassword,
  listUsersPaged,
  updateAccountPassword,
  updateUserProfile,
  updateUserRole,
  type UserListQuery,
  type UserListing,
} from "NextPress/db/queries/users";
import { auth } from "NextPress/authentication/auth";
import { deleteSessionForUser } from "NextPress/db/queries/sessions";
import { pageContentTransaction } from "NextPress/page-content/pageContentNotify";
import { CoreMails } from "NextPress/mail/coreMailTemplates";
import { nextpressMail } from "NextPress/mail/nextpressMail";
import type { CreateUserResult, UserActionResult } from "./userActionTypes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// better-auth's own minimum; enforced here because this path never reaches it.
const MIN_PASSWORD = 8;

const DENIED = { ok: false, error: "Not allowed." } as const;

export async function fetchUsers(
  query: UserListQuery
): Promise<{ rows: UserListing[]; total: number }> {
  if (!(await canCurrentUserListUsers())) return { rows: [], total: 0 };

  return listUsersPaged(query);
}

export async function createUser(
  _previous: CreateUserResult | undefined,
  formData: FormData
): Promise<CreateUserResult> {
  if (!(await canCurrentUserCreateUser())) return DENIED;

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const roleName = String(formData.get("roleName") ?? "");
  const sendWelcome = formData.get("sendWelcome") === "on";

  if (!name || !email) return { ok: false, error: "Name and email are required." };
  if (password.length < MIN_PASSWORD) {
    return { ok: false, error: `Password must be at least ${MIN_PASSWORD} characters.` };
  }

  if (!nextpressRegistries.roles.isActive(roleName)) return { ok: false, error: "Unknown role." };

  if (await findUserByEmail(email)) {
    return { ok: false, error: "That email is already registered." };
  }

  const id = await insertUserWithPassword({
    name,
    email,
    passwordHash: await hashPassword(password),
    roleName,
  });

  revalidatePath("/cpanel/users");

  if (!sendWelcome) return { ok: true, id };

  // The user already exists, so a failed mail is a warning, not an error.
  try {
    await nextpressMail({
      mailName: CoreMails.Welcome,
      to: email,
      params: { email, password },
    });
  } catch (error) {
    console.error("[nextpress] welcome mail failed", error);
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: true, id, warning: `The welcome mail was not sent: ${reason}` };
  }

  return { ok: true, id };
}

export async function saveUserProfile(
  _previous: UserActionResult | undefined,
  formData: FormData
): Promise<UserActionResult> {
  const subjectId = String(formData.get("userId") ?? "");

  const access = await canCurrentUserEditUserProfile(
    await findUserById(subjectId)
  );
  if (!access) return DENIED;

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  if (!name || !email) return { ok: false, error: "Name and email are required." };

  const existing = await findUserByEmail(email);
  if (existing && existing.id !== subjectId) {
    return { ok: false, error: "That email is already registered." };
  }

  await updateUserProfile(subjectId, { name, email });
  revalidatePath("/cpanel/users");
  return { ok: true };
}

export async function changeUserPassword(
  _previous: UserActionResult | undefined,
  formData: FormData
): Promise<UserActionResult> {
  const subjectId = String(formData.get("userId") ?? "");

  const access = await canCurrentUserEditUserProfile(
    await findUserById(subjectId)
  );
  if (!access?.canEditPassword) return DENIED;

  const next = String(formData.get("password") ?? "");
  if (next.length < MIN_PASSWORD) {
    return { ok: false, error: `Password must be at least ${MIN_PASSWORD} characters.` };
  }

  const credential = await findCredentialAccount(subjectId);
  if (!credential) return { ok: false, error: "That account has no password to change." };

  if (!access.canEditPasswordNoConfirmation) {
    const current = String(formData.get("currentPassword") ?? "");
    const matches =
      credential.password !== null &&
      (await verifyPassword({ hash: credential.password, password: current }));

    if (!matches) return { ok: false, error: "That is not your current password." };
  }

  await updateAccountPassword(credential.id, await hashPassword(next));
  revalidatePath("/cpanel/users");
  return { ok: true };
}

export async function saveUserRole(
  _previous: UserActionResult | undefined,
  formData: FormData
): Promise<UserActionResult> {
  const subjectId = String(formData.get("userId") ?? "");
  const subject = await findUserById(subjectId);

  if (!(await canCurrentUserPromoteUser(subject)) || !subject) return DENIED;

  const roleName = String(formData.get("roleName") ?? "");

  // Strict on the target while the subject's current role may be unknown: a
  // user orphaned by a deactivated addon must still be movable.
  if (!nextpressRegistries.roles.isActive(roleName)) return { ok: false, error: "Unknown role." };

  // Same hazard as deleting the last one: nobody left who can promote.
  if (
    subject.roleName === ADMIN_ROLE &&
    roleName !== ADMIN_ROLE &&
    (await countUsersWithRole(ADMIN_ROLE)) <= 1
  ) {
    return { ok: false, error: "The last administrator cannot be demoted." };
  }

  await updateUserRole(subjectId, roleName);

  await invalidateUserSessions(subjectId);
  revalidatePath("/cpanel/users");
  return { ok: true };
}

// Ending a session is part of managing the account, so it rides on the same
// access the profile form has: your own, or edit_users for someone else's.
export async function endUserSession(
  subjectId: string,
  sessionId: string
): Promise<UserActionResult> {
  const access = await canCurrentUserEndUserSession(
    await findUserById(subjectId)
  );
  if (!access) return DENIED;

  const requestHeaders = await headers();

  // Scoped to the subject in the statement itself, so a forged id names nothing
  // rather than reaching another account's session.
  const ended = await deleteSessionForUser(sessionId, subjectId);
  if (!ended) return DENIED;

  // The user is gone, but the cache would serve it for the rest of its TTL --
  // the window the revocation exists to close.
  await invalidateSessionByToken(ended.token);

  // Ending your own: the cookie outlives the user, and proxy.ts waves through
  // anything that merely has one. signOut clears it via nextCookies().
  const cookie = getSessionCookie(requestHeaders);
  if (cookie?.startsWith(`${ended.token}.`)) {
    await auth.api.signOut({ headers: requestHeaders }).catch(() => undefined);
  }

  revalidatePath(`/cpanel/users/${subjectId}`);
  return { ok: true };
}

export async function deleteUser(
  subjectId: string,
  inheritorId: string
): Promise<UserActionResult> {
  const access = await canCurrentUserDeleteUser(await findUserById(subjectId));
  if (!access) return DENIED;
  if (!access.canDelete) return { ok: false, error: access.refusalMessage! };

  if (subjectId === inheritorId) {
    return { ok: false, error: "Pick someone else to inherit user data." };
  }

  const inheritor = await findUserById(inheritorId);
  if (!inheritor) return { ok: false, error: "Unknown user to reassign to." };

  // Before the delete, so no request caches a session of the user again meanwhile.
  await invalidateUserSessions(subjectId);

  await pageContentTransaction((tx) => deleteUserReassigning(subjectId, inheritorId, tx));
  revalidatePath("/cpanel/users");
  return { ok: true };
}

