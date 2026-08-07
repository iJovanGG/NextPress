"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import type { MediaDetail } from "NextPress/db/queries/media";
import FileIcon from "NextPress/components/FileIcon";
import MediaDetailFields from "NextPress/cpanel-components/media/MediaDetailFields";
import { deleteMedia, fetchMediaDetail } from "../actions";

export default function MediaDetailModal({
  mediaId,
  onClose,
}: {
  mediaId: number;
  // `deleted` tells the host whether its items are now stale; closing without
  // deleting leaves them correct.
  onClose: (deleted: boolean) => void;
}) {
  const [detail, setDetail] = useState<MediaDetail>();
  const [missing, setMissing] = useState(false);
  const [deleting, startDelete] = useTransition();

  useEffect(() => {
    let live = true;

    fetchMediaDetail(mediaId)
      .then((found) => {
        if (!live) return;
        if (found) setDetail(found);
        else setMissing(true);
      })
      // Closing mid-flight is the common case, so a failure is only worth
      // reporting as "not found" -- there is nothing here to retry.
      .catch(() => live && setMissing(true));

    return () => {
      live = false;
    };
  }, [mediaId]);

  // Escape works before the fetch resolves, so it is bound to the document
  // rather than to the dialog, which has nothing focusable while loading.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={detail ? detail.filename : "Media details"}
      onMouseDown={(event) => {
        // Only the backdrop closes, so a text selection ending outside the
        // panel does not dismiss it.
        if (event.target === event.currentTarget) onClose(false);
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-sm md:p-8"
    >
      <div className="flex h-[92vh] w-full max-w-[1600px] flex-col overflow-hidden rounded-3xl bg-white shadow-theme-xl dark:bg-gray-900">
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4 dark:border-gray-800">
          {/* Not uppercased, unlike the other panel headers: this is a filename
              and case is part of it. */}
          <span className="truncate text-sm font-semibold text-gray-800 dark:text-gray-200">
            {detail ? detail.filename : "Attachment details"}
          </span>

          <button
            type="button"
            aria-label="Close details"
            onClick={() => onClose(false)}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-current">
              <path d="M4.7 3.3 8 6.6l3.3-3.3 1.4 1.4L9.4 8l3.3 3.3-1.4 1.4L8 9.4l-3.3 3.3-1.4-1.4L6.6 8 3.3 4.7z" />
            </svg>
          </button>
        </div>

        {missing && (
          <p className="p-8 text-sm text-gray-500 dark:text-gray-400">
            This file no longer exists.
          </p>
        )}

        {!detail && !missing && (
          <p className="p-8 text-sm text-gray-500 dark:text-gray-400">Loading...</p>
        )}

        {detail && (
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            {/* Preview. Checkerboard shows through anything transparent. */}
            <div
              className="flex min-h-[260px] flex-1 items-center justify-center overflow-auto bg-gray-100 p-6 dark:bg-gray-900"
              style={{
                backgroundImage:
                  "repeating-conic-gradient(rgba(128,128,128,.14) 0% 25%, transparent 0% 50%)",
                backgroundSize: "24px 24px",
              }}
            >
              <MediaPreview detail={detail} />
            </div>

            <div className="flex w-full shrink-0 flex-col overflow-y-auto border-t border-gray-200 md:w-[26rem] md:border-l md:border-t-0 dark:border-gray-800">
              <MediaDetailFields
                detail={detail}
                footer={
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => {
                      if (!confirm(`Delete ${detail.filename}?`)) return;
                      startDelete(async () => {
                        await deleteMedia(detail.id);
                        onClose(true);
                      });
                    }}
                    className="cursor-pointer text-sm text-error-600 hover:underline disabled:cursor-default disabled:opacity-50 dark:text-error-400"
                  >
                    {deleting ? "Deleting..." : "Delete permanently"}
                  </button>
                }
              />
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

function MediaPreview({ detail }: { detail: MediaDetail }) {
  if (detail.mimeType.startsWith("image/")) {
    // Plain <img>: R2 serves through Cloudflare's CDN already, so
    // next/image would add an optimisation hop through this server.
    return (
      <img
        src={detail.url}
        alt={detail.alt ?? detail.filename}
        className="max-h-full max-w-full object-contain shadow-sm"
      />
    );
  }

  if (detail.mimeType.startsWith("video/")) {
    return <video src={detail.url} controls preload="metadata" className="max-h-full max-w-full shadow-sm" />;
  }

  return <FileIcon filename={detail.filename} className="size-40 text-gray-400 dark:text-gray-500" />;
}
