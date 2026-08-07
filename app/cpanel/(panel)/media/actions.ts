"use server";

import { revalidatePath } from "next/cache";
import { canCurrentUserManageMedia } from "NextPress/guards/mediaGuards";
import {
  deleteMediaById,
  findMediaById,
  findMediaDetail,
  type MediaDetail,
} from "NextPress/db/queries/media";
import { deleteObject } from "NextPress/media/storage";

export async function deleteMedia(mediaId: number): Promise<void> {
  const entry = await findMediaById(mediaId);
  if (!entry) return;

  // Was requireUser alone: any valid session reached the object delete.
  if (!(await canCurrentUserManageMedia(entry))) return;

  const keys = [
    ...new Set([
      entry.key,
      ...Object.values(entry.variants ?? {}).map((variant) => variant.key),
    ]),
  ];

  // Objects first: a failed delete then leaves orphaned objects rather than a
  // record pointing at nothing, which would render as a broken image.
  await Promise.all(keys.map((key) => deleteObject(key)));
  await deleteMediaById(mediaId);

  revalidatePath("/cpanel/media");
}

// One round trip for a selection, rather than one per tile. Unauthorised ids
// are skipped rather than refused, matching deleteMedia -- a selection spanning
// someone else's upload deletes what it may.
export async function deleteManyMedia(mediaIds: number[]): Promise<void> {
  if (mediaIds.length === 0) return;

  const entries = await Promise.all(
    [...new Set(mediaIds)].map(async (mediaId) => {
      const entry = await findMediaById(mediaId);
      if (!entry) return undefined;

      // currentUser is wrapped in React cache(), so this reads the session once
      // for the whole action rather than once per file.
      return (await canCurrentUserManageMedia(entry)) ? entry : undefined;
    })
  );

  const allowed = entries.filter((entry) => entry !== undefined);
  if (allowed.length === 0) return;

  const keys = [
    ...new Set(
      allowed.flatMap((entry) => [
        entry.key,
        ...Object.values(entry.variants ?? {}).map((variant) => variant.key),
      ])
    ),
  ];

  await Promise.all(keys.map((key) => deleteObject(key)));
  await Promise.all(allowed.map((entry) => deleteMediaById(entry.id)));

  revalidatePath("/cpanel/media");
}

// Fetched on open rather than carried in the table items: alt, dimensions and
// variants are needed by one file at a time, and the list payload is serialised
// into the page source for all of them.
export async function fetchMediaDetail(
  mediaId: number
): Promise<MediaDetail | null> {
  const entry = await findMediaById(mediaId);
  if (!(await canCurrentUserManageMedia(entry))) return null;

  return (await findMediaDetail(mediaId)) ?? null;
}
