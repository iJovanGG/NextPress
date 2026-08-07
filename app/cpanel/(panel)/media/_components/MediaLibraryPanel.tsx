"use client";

import { useCallback, useRef, useState } from "react";
import MediaLibrary, {
  type MediaLibraryHandle,
} from "NextPress/cpanel-components/media/MediaLibrary";
import type { MediaLibraryConfig } from "NextPress/cpanel-components/media/types";
import type { MediaListItem } from "NextPress/db/queries/media";
import type { TableResult } from "NextPress/cpanel-components/table/types";
import MediaDetailModal from "./MediaDetailModal";
import { fetchMedia, requestUpload } from "NextPress/media/actions";
import { deleteManyMedia } from "../actions";

// The whole library, every type, dropping anywhere on the page.
const CONFIG: MediaLibraryConfig = {
  multipleSelect: true,
  mediaTypes: [],
  dropTarget: "window",
  syncUrl: true,
};

export default function MediaLibraryPanel({
  initialData,
}: {
  initialData: TableResult<MediaListItem>;
}) {
  const [openId, setOpenId] = useState<number>();
  const library = useRef<MediaLibraryHandle>(null);

  // The grid holds its items in state, so a delete from the modal has to name
  // the item it removed -- router.refresh() only replaces the server-rendered
  // page, and the modal is out here rather than inside the grid.
  const close = useCallback(
    (deleted: boolean) => {
      if (deleted && openId !== undefined) library.current?.remove([openId]);
      setOpenId(undefined);
    },
    [openId]
  );

  return (
    <>
      <MediaLibrary
        config={CONFIG}
        initialData={initialData}
        getData={fetchMedia}
        requestUpload={requestUpload}
        deleteMany={deleteManyMedia}
        onOpenDetail={setOpenId}
        provideHandle={(handle) => {
          library.current = handle;
        }}
      />

      {openId !== undefined && (
        <MediaDetailModal mediaId={openId} onClose={close} />
      )}
    </>
  );
}
