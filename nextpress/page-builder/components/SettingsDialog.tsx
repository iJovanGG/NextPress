"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "NextPress/cpanel-components/icons";

// The frame of the builder's settings modals: the backdrop, the heading and the close button.
export default function SettingsDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      onMouseDown={(event) => {
        // Only the backdrop itself closes, so a drag ending outside the dialog
        // does not discard the edits.
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-72 flex items-center justify-center bg-gray-900/50 p-6 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-theme-xl dark:bg-gray-900">
        <div className="flex items-center justify-between gap-4 border-b border-gray-200 px-6 py-4 dark:border-gray-800">
          <span className="text-theme-xl font-semibold text-gray-800 dark:text-white/90">{title}</span>

          <button
            type="button"
            aria-label={`Close ${title.toLowerCase()}`}
            onClick={onClose}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
          >
            <CloseIcon className="size-5" />
          </button>
        </div>

        {children}
      </div>
    </div>,
    window.document.body
  );
}
