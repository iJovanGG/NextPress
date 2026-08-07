"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import BooleanControl from "NextPress/components/input-controls/components/BooleanControl";
import { DangerAdminButton, SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { PERMANENT_REDIRECT_NOTE } from "NextPress/routing/permanentRedirectNote";

export default function TermDeleteModal({
  title,
  routable,
  onCancel,
  onConfirm,
}: {
  title: string;
  // Only a routable taxonomy has urls to redirect.
  routable: boolean;
  onCancel: () => void;
  onConfirm: (createRedirectRoute: boolean) => void;
}) {
  const [redirect, setRedirect] = useState(true);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="term-delete-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-sm"
    >
      <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl bg-white p-6 shadow-theme-xl dark:bg-gray-900">
        <h2 id="term-delete-title" className="text-base font-semibold text-gray-800 dark:text-white/90">
          Delete &quot;{title}&quot;?
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">Its children move up one level.</p>

        {routable && (
          <div className="flex flex-col gap-1.5">
            <label className="flex items-center gap-3 text-sm text-gray-700 dark:text-gray-400">
              <BooleanControl
                type="boolean"
                name="createRedirectRoute"
                value={redirect}
                onChange={(value) => setRedirect(value === true)}
              />
              Redirect the old URLs of its children
            </label>
            {redirect && (
              <p className="text-theme-xs text-gray-500 dark:text-gray-400">{PERMANENT_REDIRECT_NOTE}</p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-3">
          <SecondaryAdminButton type="button" onClick={onCancel}>
            Cancel
          </SecondaryAdminButton>
          <DangerAdminButton type="button" onClick={() => onConfirm(routable && redirect)}>
            Delete
          </DangerAdminButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
