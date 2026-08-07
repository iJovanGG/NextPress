import { and, asc, count, desc, eq, ilike, inArray } from "drizzle-orm";
import { searchText } from "NextPress/helpers/searchLimits";
import { db, type DbExecutor } from "../client";
import {
  media,
  type Media,
  type MediaStatus,
  type MediaVariant,
  type MediaVariants,
} from "../schema/media";
import { publicUrl } from "NextPress/media/config";
import { escapeLike } from "./slug";

// What the library table renders. Narrower than the row on purpose: whatever a
// query returns is serialised into the page source, so `alt` and the dimension
// columns stay out until something displays them.
export interface MediaListItem {
  id: number;
  filename: string;
  mimeType: string;
  size: number;
  // Carried in the list payload so an inserting caller can set intrinsic
  // dimensions without a second fetch.
  width: number | null;
  height: number | null;
  createdAt: Date;
  // Composed here rather than in the browser: the base URL is server-only
  // config, and the client has no business knowing how a key becomes a URL.
  url: string;
  // Falls back to the full object for rows with no thumb derivative.
  thumbUrl: string;
}

// `label` is the variants key lifted into the object, so the UI can map a list.
export interface MediaDetailVariant extends MediaVariant {
  label: string;
  url: string;
}

// Separate from MediaListItem: these fields are dead weight in a 20-item payload.
export interface MediaDetail {
  id: number;
  filename: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  status: MediaStatus;
  createdAt: Date;
  url: string;
  variants: MediaDetailVariant[];
}

// Adds `key` and `userId` to what the list carries.
export interface MediaEntry {
  id: number;
  key: string;
  filename: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  userId: string | null;
  status: MediaStatus;
  createdAt: Date;
  variants: MediaVariants;
}

function toMediaEntry(stored: Media): MediaEntry {
  return {
    id: stored.id,
    key: stored.key,
    filename: stored.filename,
    mimeType: stored.mimeType,
    size: stored.size,
    width: stored.width,
    height: stored.height,
    alt: stored.alt,
    userId: stored.userId,
    status: stored.status,
    createdAt: stored.createdAt,
    variants: stored.variants,
  };
}

const LIST_COLUMNS = {
  id: media.id,
  key: media.key,
  filename: media.filename,
  mimeType: media.mimeType,
  size: media.size,
  width: media.width,
  height: media.height,
  createdAt: media.createdAt,
  variants: media.variants,
} as const;

export interface MediaListQuery {
  search?: string;
  authorId?: string;
  // Exact types rather than a pattern: the supported set is small and closed,
  // so nothing a caller writes reaches SQL. Empty means every type.
  mimeTypes?: string[];
  status?: MediaStatus;
  sortKey?: string;
  sortDirection?: "asc" | "desc";
  page?: number;
  perPage?: number;
}

const MEDIA_SORT_COLUMNS = {
  filename: media.filename,
  mimeType: media.mimeType,
  size: media.size,
  createdAt: media.createdAt,
} as const;


// The row exists before the URL is signed: the server never sees the upload, so
// this is the only record that one was authorised. What actually arrived is
// written later by whatever verifies it.
export interface PendingMediaInput {
  key: string;
  filename: string;
  mimeType: string;
  size: number;
  userId: string;
  alt?: string;
}

export async function createPendingMedia(input: PendingMediaInput, executor: DbExecutor = db): Promise<number> {
  const [saved] = await executor
    .insert(media)
    .values({
      key: input.key,
      alt: input.alt,
      filename: input.filename,
      mimeType: input.mimeType,
      size: input.size,
      userId: input.userId,
      status: "pending",
    })
    .returning();

  return saved.id;
}

// The objects are deleted on rejection, so the row is all that is left of the
// attempt. Kept briefly rather than removed so the reason can be shown.
// Guarded like the success path: a failure arriving after the row has settled
// must not undo it.
export async function failMediaUpload(mediaId: number, executor: DbExecutor = db): Promise<boolean> {
  const updated = await executor
    .update(media)
    .set({ status: "failed", updatedAt: new Date() })
    .where(and(eq(media.id, mediaId), eq(media.status, "pending")))
    .returning({ id: media.id });

  return updated.length > 0;
}

// What a verifier reports back once it has looked at the bytes. This is the
// source of truth for everything the server could not see for itself, so the
// caller validates its shape before any of it reaches here.
// `key` is the stored object, which a verifier may have written under another name.
export interface VerifiedUpload {
  key: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  filename?: string;
  variants: MediaVariants;
}

// Conditional on `pending`, which is what makes a repeated delivery harmless:
// queues are at-least-once, so the same result can arrive twice, and the second
// must not overwrite a row that has already settled. False means the row was
// already decided, never that something went wrong.
export async function completeMediaUpload(
  mediaId: number,
  verified: VerifiedUpload,
  executor: DbExecutor = db
): Promise<boolean> {
  const updated = await executor
    .update(media)
    .set({
      key: verified.key,
      mimeType: verified.mimeType,
      size: verified.size,
      width: verified.width ?? null,
      height: verified.height ?? null,
      ...(verified.filename ? { filename: verified.filename } : {}),
      variants: verified.variants,
      status: "ready",
      updatedAt: new Date(),
    })
    .where(and(eq(media.id, mediaId), eq(media.status, "pending")))
    .returning({ id: media.id });

  return updated.length > 0;
}

// The list projection for one file, so an event carrying a file and a page of
// them cannot describe the same file differently.
export function toMediaListItem(source: {
  id: number;
  key: string;
  filename: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  createdAt: Date;
  variants: MediaVariants | null;
}): MediaListItem {
  return {
    id: source.id,
    filename: source.filename,
    mimeType: source.mimeType,
    size: source.size,
    width: source.width,
    height: source.height,
    createdAt: source.createdAt,
    url: publicUrl(source.key),
    thumbUrl: publicUrl(source.variants?.thumb?.key ?? source.key),
  };
}

export async function findMediaById(id: number): Promise<MediaEntry | undefined> {
  const [stored] = await db.select().from(media).where(eq(media.id, id)).limit(1);
  return stored ? toMediaEntry(stored) : undefined;
}

// Ready files only, in the requested order. An id with no ready file is left out.
export async function findMediaByIds(ids: number[]): Promise<MediaEntry[]> {
  if (ids.length === 0) return [];

  const stored = await db
    .select()
    .from(media)
    .where(and(inArray(media.id, ids), eq(media.status, "ready")));

  const byId = new Map(stored.map((entry) => [entry.id, toMediaEntry(entry)]));
  return ids.map((id) => byId.get(id)).filter((entry): entry is MediaEntry => entry !== undefined);
}

export async function findMediaDetail(
  id: number
): Promise<MediaDetail | undefined> {
  const entry = await findMediaById(id);
  if (!entry) return undefined;

  const stored = entry.variants ?? {};
  // Widest first, so derivatives read as progressively smaller renditions.
  const labels = Object.keys(stored).sort(
    (a, b) => (stored[b].width ?? 0) - (stored[a].width ?? 0)
  );

  return {
    id: entry.id,
    filename: entry.filename,
    mimeType: entry.mimeType,
    size: entry.size,
    width: entry.width,
    height: entry.height,
    alt: entry.alt,
    status: entry.status,
    createdAt: entry.createdAt,
    url: publicUrl(entry.key),
    variants: labels.map((label) => ({
      ...stored[label],
      label,
      url: publicUrl(stored[label].key),
    })),
  };
}

// Defaults to "ready" so abandoned uploads stay out of the library.
export async function listMediaPaged(
  query: MediaListQuery = {}
): Promise<{ rows: MediaListItem[]; total: number }> {
  const perPage = Math.max(1, query.perPage ?? 20);
  const page = Math.max(1, query.page ?? 1);

  const filters = [eq(media.status, query.status ?? "ready")];

  if (query.authorId) {
    filters.push(eq(media.userId, query.authorId));
  }

  if (query.mimeTypes?.length) {
    filters.push(inArray(media.mimeType, query.mimeTypes));
  }

  const search = searchText(query.search);
  if (search) {
    filters.push(ilike(media.filename, `%${escapeLike(search)}%`));
  }

  const where = and(...filters);

  const column =
    MEDIA_SORT_COLUMNS[query.sortKey as keyof typeof MEDIA_SORT_COLUMNS] ??
    media.createdAt;
  const direction = query.sortDirection === "asc" ? asc : desc;

  const rows = await db
    .select(LIST_COLUMNS)
    .from(media)
    .where(where)
    .orderBy(direction(column))
    .limit(perPage)
    .offset((page - 1) * perPage);

  const listed = rows.map(toMediaListItem);

  const [counted] = await db
    .select({ value: count() })
    .from(media)
    .where(where);

  return { rows: listed, total: counted?.value ?? 0 };
}

export async function deleteMediaById(id: number): Promise<boolean> {
  const deleted = await db.delete(media).where(eq(media.id, id)).returning();
  return deleted.length > 0;
}
