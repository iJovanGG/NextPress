"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import MediaLibrary from "NextPress/cpanel-components/media/MediaLibrary";
import type { MediaLibraryConfig } from "NextPress/cpanel-components/media/types";
import AdminButton, { PrimaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import type { MediaListItem } from "NextPress/db/queries/media";
import { fetchMedia, pickMedia, requestUpload } from "NextPress/media/actions";
import type { PickedMedia } from "NextPress/media/pickedMedia";

// Hidden rather than unmounted on close, so the library keeps its page, search
// and selection. Above the builder modals (z-72): a picker can open from the page settings modal.
export default function FilePickerModal({
  open,
  mediaTypes,
  onPick,
  onClose,
}: {
  open: boolean;
  mediaTypes: string[];
  onPick: (value: PickedMedia) => void;
  onClose: () => void;
}) {
  const [selection, setSelection] = useState<MediaListItem[]>([]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string>();

  const config = useMemo<MediaLibraryConfig>(
    () => ({
      multipleSelect: false,
      mediaTypes,
      dropTarget: "container",
      syncUrl: false,
      hideDelete: true,
    }),
    [mediaTypes]
  );

  const pick = async () => {
    const [chosen] = selection;
    if (!chosen) return;

    setPicking(true);
    setError(undefined);
    try {
      const value = await pickMedia(chosen.id);
      if (!value) {
        setError("That file is no longer available.");
        return;
      }
      onPick(value);
    } catch {
      setError("Could not pick the file.");
    } finally {
      setPicking(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose a file"
      hidden={!open}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // React bubbles through the portal, so a host modal would close too.
        event.stopPropagation();
        onClose();
      }}
      onMouseDown={(event) => {
        // Only the backdrop closes, so a drag ending outside the panel does not.
        if (event.target === event.currentTarget) onClose();
      }}
      className="nextpress-filepicker-modal fixed inset-0 z-74 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-sm md:p-8"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-theme-xl dark:bg-gray-900">
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <MediaLibrary
            config={config}
            getData={fetchMedia}
            requestUpload={requestUpload}
            onSelectionChange={setSelection}
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
          {error && <ErrorAlert className="mr-auto">{error}</ErrorAlert>}
          <AdminButton onClick={onClose}>Cancel</AdminButton>
          <PrimaryAdminButton
            disabled={selection.length !== 1 || picking}
            onClick={() => void pick()}
          >
            Pick
          </PrimaryAdminButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
