"use client";

import { useId } from "react";
import { createPortal } from "react-dom";
import { DangerAdminButton, SecondaryAdminButton } from "./AdminButton";
import { WarningAlert } from "./AdminAlert";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  // Each one is shown as a warning under the message.
  warnings?: string[];
}

// Asks before a destructive step. Cancel takes the focus, so Enter does not
// destroy by accident; z-80 puts it above the builder's open menu.
export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  warnings = [],
  onConfirm,
  onCancel,
}: ConfirmOptions & { onConfirm: () => void; onCancel: () => void }) {
  const id = useId();

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-message`}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      className="fixed inset-0 z-80 flex items-center justify-center bg-gray-900/50 p-6 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-theme-xl dark:bg-gray-900">
        <h2
          id={`${id}-title`}
          className="text-theme-xl font-semibold text-gray-800 dark:text-white/90"
        >
          {title}
        </h2>
        <p id={`${id}-message`} className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          {message}
        </p>
        {warnings.map((warning) => (
          <WarningAlert key={warning} className="mt-4">
            {warning}
          </WarningAlert>
        ))}

        <div className="mt-6 flex justify-end gap-3">
          <SecondaryAdminButton autoFocus onClick={onCancel}>
            Cancel
          </SecondaryAdminButton>
          <DangerAdminButton onClick={onConfirm}>{confirmLabel}</DangerAdminButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
