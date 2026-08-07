"use client";

import { useState, useTransition } from "react";
import { DangerAdminButton } from "NextPress/cpanel-components/AdminButton";
import ConfirmDialog from "NextPress/cpanel-components/ConfirmDialog";
import { purgeBuilderStylesheetCache, type PurgeResult } from "./actions";

export default function PurgeStylesheetCacheButton() {
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<PurgeResult>();
  const [pending, startTransition] = useTransition();

  const purge = () => {
    setConfirming(false);
    startTransition(async () => setResult(await purgeBuilderStylesheetCache()));
  };

  return (
    <div className="flex items-center gap-3">
      <DangerAdminButton disabled={pending} onClick={() => setConfirming(true)}>
        {pending ? "Purging..." : "Purge stylesheet cache"}
      </DangerAdminButton>
      {result && (
        <span
          role="status"
          className={
            "error" in result
              ? "text-sm text-error-600 dark:text-error-400"
              : "text-sm text-gray-500 dark:text-gray-400"
          }
        >
          {"error" in result
            ? result.error
            : `Deleted ${result.deleted} ${result.deleted === 1 ? "file" : "files"}.`}
        </span>
      )}
      {confirming && (
        <ConfirmDialog
          title="Purge the stylesheet cache?"
          message="Every converted stylesheet is deleted. The next builder load converts them again."
          confirmLabel="Purge"
          onConfirm={purge}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
