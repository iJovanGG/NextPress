import { currentUser } from "NextPress/authentication/currentUser";
import { CoreCapabilities } from "NextPress/authorization/capabilityKeys";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface MediaSubject {
  userId: string | null;
}

export interface MediaListAccess {
  // What the list query may see. authorId undefined means every uploader's,
  // mirroring PageTypeListAccess.visibility so the two lists scope alike.
  visibility: { authorId?: string };
}

export async function canCurrentUserListMedia(): Promise<
  MediaListAccess | undefined
> {
  const user = await currentUser();
  if (!user) return undefined;

  if (nextpressRegistries.roles.can(user.userRole, CoreCapabilities.ManageMedia)) {
    return { visibility: {} };
  }

  if (!nextpressRegistries.roles.can(user.userRole, CoreCapabilities.MediaUpload)) return undefined;

  return { visibility: { authorId: user.userId } };
}

// The list rule for one record, so a pick or a save cannot reach a record that the
// user's list does not show.
export function isMediaListed(access: MediaListAccess, subject: MediaSubject): boolean {
  const { authorId } = access.visibility;
  return authorId === undefined || subject.userId === authorId;
}

// No subject: whether you may upload at all does not depend on a record, and the
// record does not exist yet.
export async function canCurrentUserUploadMedia(): Promise<
  { authorId: string } | undefined
> {
  const user = await currentUser();
  if (!user) return undefined;

  const allowed =
    nextpressRegistries.roles.can(user.userRole, CoreCapabilities.MediaUpload) ||
    nextpressRegistries.roles.can(user.userRole, CoreCapabilities.ManageMedia);

  // The id the pending record is stamped with, so the caller never reads the
  // session a second time to answer a question this already resolved.
  return allowed ? { authorId: user.userId } : undefined;
}

// Deleting destroys the stored objects, and editing rewrites what a published
// page renders, so both go through this.
export async function canCurrentUserManageMedia(
  subject: MediaSubject | undefined
): Promise<boolean> {
  const user = await currentUser();
  if (!user || !subject) return false;

  if (nextpressRegistries.roles.can(user.userRole, CoreCapabilities.ManageMedia)) return true;

  if (!nextpressRegistries.roles.can(user.userRole, CoreCapabilities.MediaUpload)) return false;

  // A record with no uploader predates the column, so it belongs to nobody and
  // only the superset reaches it.
  return subject.userId === user.userId;
}
