// Pure checks, safe to import from client components: the modal runs them to
// disable a choice, and storage runs them again since a Server Action cannot
// trust the browser's check.

import type { PageStatus } from "NextPress/db/schema/pages";
import { SLUG_INPUT_MAX_LENGTH } from "NextPress/db/schema/slugLimits";

// Slugs arrive from Server Actions and addon manifests, so they are constrained
// rather than trusted -- a flat name, never a path or query fragment.
export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9_-]{1,64}$/i.test(slug);
}

// A page slug is as long as the input and the title slug, which leave room for a suffix.
export function isValidPageSlug(slug: string): boolean {
  return new RegExp(`^[a-z0-9_-]{1,${SLUG_INPUT_MAX_LENGTH}}$`, "i").test(slug);
}

export const PUBLISH_NEEDS_TITLE =
  "A page needs a title before it can be published.";

export const PUBLISH_NOT_ALLOWED = "You cannot publish pages of that type.";

export const TRASHED_PAGE_ERROR = "The page is in the trash. Restore it first.";

export function hasPublishableTitle(title: string | undefined | null): boolean {
  return (title ?? "").trim() !== "";
}

export const INVALID_SLUG =
  `A slug may only use letters, digits, "-" and "_", up to ${SLUG_INPUT_MAX_LENGTH} characters.`;

// Why this write may not land, or undefined when it may. `title` is the one the
// page will have after the write, which the caller resolves when it is unchanged.
export function canPublishPage(page: {
  slug?: string;
  title?: string | null;
  status?: PageStatus;
}): string | undefined {
  if (page.slug !== undefined && !isValidPageSlug(page.slug)) return INVALID_SLUG;

  if (page.status === "published" && !hasPublishableTitle(page.title))
    return PUBLISH_NEEDS_TITLE;

  return undefined;
}
