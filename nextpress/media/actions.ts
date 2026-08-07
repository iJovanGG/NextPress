"use server";

import {
  canCurrentUserListMedia,
  canCurrentUserUploadMedia,
  isMediaListed,
} from "NextPress/guards/mediaGuards";
import { createMediaUpload } from "NextPress/db/queries/fileUploads";
import {
  findMediaById,
  findMediaByIds,
  listMediaPaged,
  type MediaEntry,
  type MediaListItem,
} from "NextPress/db/queries/media";
import type { PickedMedia, PickedMediaSize } from "./pickedMedia";
import { presignUploadTicket, type UploadTicket } from "./uploadTicket";
import { CANONICAL_VARIANT, VARIANT_BOUNDS } from "./uploadFlags";
import {
  buildObjectPrefix,
  canonicalKeyFor,
  isAllowedType,
  limitLabel,
  maxBytesFor,
} from "./uploadPolicy";
import type { TableQuery, TableResult } from "NextPress/cpanel-components/table/types";

// Only metadata crosses these actions -- the file itself goes straight from the
// browser to R2 against a presigned URL, so the 1MB server action body limit
// never applies and nothing buffers an upload in this process.

export type { UploadTicket };

// A rejection is returned, not thrown: Next redacts a thrown server action
// error in production, which would leave the uploader with no usable reason.
// Same intent as ServerException on the server action side.
export type UploadResponse =
  | { ok: true; ticket: UploadTicket }
  | { ok: false; rejected: string };

// The canonical object is the upload itself, so only derivatives are listed.
const VARIANT_SIZES = Object.entries(VARIANT_BOUNDS)
  .filter(([label]) => label !== CANONICAL_VARIANT)
  .map(([label, size]) => `${label}=${size}`)
  .join(",");

// Guarded harder than the others: reaching it means writing to the bucket.
export async function requestUpload(input: {
  filename: string;
  contentType: string;
  size: number;
  alt?: string;
}): Promise<UploadResponse> {
  const access = await canCurrentUserUploadMedia();
  if (!access) return { ok: false, rejected: "Not allowed." };

  // The client cannot be trusted for any of these and R2 sees the PUT directly,
  // so this is the last point at which a file can be refused before its bytes
  // are in the bucket. What actually arrived is sniffed later by the worker.
  if (!isAllowedType(input.contentType)) {
    return {
      ok: false,
      rejected: `Unsupported file type: ${input.contentType}`,
    };
  }
  if (!Number.isFinite(input.size) || input.size <= 0) {
    return { ok: false, rejected: "Invalid file size." };
  }

  const limit = maxBytesFor(input.contentType);
  if (input.size > limit) {
    return {
      ok: false,
      rejected: `File is larger than ${limitLabel(limit)}.`,
    };
  }

  // One folder per upload: the canonical object now, whatever variants the
  // worker derives later. A key outside this prefix is not part of this upload,
  // which is what the result endpoint checks.
  const prefix = buildObjectPrefix();
  const key = canonicalKeyFor(prefix, input.contentType);

  // The record exists before the URL is signed: the server never sees the upload,
  // so there would otherwise be no record that one was authorised.
  const { uploadId } = await createMediaUpload({
    key,
    filename: input.filename,
    mimeType: input.contentType,
    size: input.size,
    userId: access.authorId,
    alt: typeof input.alt === "string" && input.alt.trim() ? input.alt.trim() : undefined,
  });

  // After the record, because the id is signed into the object's metadata: it is
  // what lets an R2 event name the upload it belongs to.
  const ticket = await presignUploadTicket(key, input.contentType, input.size, uploadId, VARIANT_SIZES, "public");
  return { ok: true, ticket };
}

export async function fetchMedia(
  query: TableQuery
): Promise<TableResult<MediaListItem>> {
  const access = await canCurrentUserListMedia();
  if (!access) return { rows: [], total: 0 };

  const { rows, total } = await listMediaPaged({
    authorId: access.visibility.authorId,
    search: query.filters.search || undefined,
    mimeTypes: query.filters.mimeTypes
      ? query.filters.mimeTypes.split(",")
      : undefined,
    sortKey: query.sortKey,
    sortDirection: query.sortDirection,
    page: query.page,
    perPage: query.perPage,
  });

  return { rows, total };
}

function sizeOf(source: { key: string; width?: number | null; height?: number | null }): PickedMediaSize {
  return {
    key: source.key,
    ...(source.width != null && { width: source.width }),
    ...(source.height != null && { height: source.height }),
  };
}

function pickedMediaFromEntry(entry: MediaEntry): PickedMedia {
  const variants = Object.entries(entry.variants ?? {}).map(
    ([label, variant]) => [label, sizeOf(variant)] as const
  );

  return {
    mediaId: entry.id,
    filename: entry.filename,
    mimeType: entry.mimeType,
    size: entry.size,
    alt: entry.alt,
    // `full` last, so a variant cannot take its label.
    sizes: { ...Object.fromEntries(variants), full: sizeOf(entry) },
  };
}

// The file picker's value for one file. Nothing for a file the user's list does
// not show, or one that is not ready.
export async function pickMedia(mediaId: number): Promise<PickedMedia | undefined> {
  const access = await canCurrentUserListMedia();
  if (!access || !Number.isInteger(mediaId)) return undefined;

  const entry = await findMediaById(mediaId);
  if (!entry || entry.status !== "ready" || !isMediaListed(access, entry)) return undefined;

  return pickedMediaFromEntry(entry);
}

// The gallery's batch equivalent of pickMedia: the same ready and list-access
// rules, one query for every id, kept in the requested order. An id with no
// usable file is left out, so the caller can tell which ones are gone.
export async function pickManyMedia(mediaIds: number[]): Promise<PickedMedia[]> {
  const access = await canCurrentUserListMedia();
  if (!access || mediaIds.length === 0) return [];

  const entries = await findMediaByIds(mediaIds);
  const byId = new Map(entries.filter((entry) => isMediaListed(access, entry)).map((entry) => [entry.id, entry]));

  return mediaIds
    .map((id) => byId.get(id))
    .filter((entry): entry is MediaEntry => entry !== undefined)
    .map(pickedMediaFromEntry);
}
