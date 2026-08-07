import type { ConfirmOptions } from "NextPress/cpanel-components/ConfirmDialog";
import type { PageStatus } from "NextPress/db/schema/pages";
import {
  specialPageTrashWarning,
  specialPageUnpublishWarning,
} from "NextPress/special-pages/protectedPageMessage";

// Always asks: a stored page goes to the trash, a new one is discarded.
export function trashConfirmation(page: { id?: number; dirty: boolean; specialLabel?: string }): ConfirmOptions {
  if (page.id === undefined) {
    return {
      title: "Discard this page?",
      message: "This page was never saved, so nothing of it is kept.",
      confirmLabel: "Discard",
    };
  }
  return {
    title: "Move this page to the trash?",
    message: page.dirty
      ? "You can restore it from the trash. Unsaved changes are lost."
      : "You can restore it from the trash.",
    confirmLabel: "Move to trash",
    ...(page.specialLabel !== undefined && { warnings: [specialPageTrashWarning(page.specialLabel)] }),
  };
}

// Asks only when the save unpublishes a page that holds a special type, since that clears the type.
export function unpublishConfirmation(page: {
  savedStatus?: PageStatus;
  pageStatus: PageStatus;
  specialLabel?: string;
}): ConfirmOptions | undefined {
  const unpublishes = page.savedStatus === "published" && page.pageStatus !== "published";
  if (!unpublishes || page.specialLabel === undefined) return undefined;
  return {
    title: "Unpublish this page?",
    message: "The page leaves the public site when it saves.",
    confirmLabel: "Unpublish",
    warnings: [specialPageUnpublishWarning(page.specialLabel)],
  };
}
