"use client";

import { useState, useTransition } from "react";
import { DangerAdminButton } from "NextPress/cpanel-components/AdminButton";
import ConfirmDialog from "NextPress/cpanel-components/ConfirmDialog";
import { purgeCdnEverything, type PurgeEverythingResult } from "./actions";

export default function PurgeCdnButton({ disabled }: { disabled: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<PurgeEverythingResult>();
  const [pending, startTransition] = useTransition();

  const purge = () => {
    setConfirming(false);
    startTransition(async () => setResult(await purgeCdnEverything()));
  };

  return (
    <div className="flex items-center gap-3">
      <DangerAdminButton disabled={disabled || pending} onClick={() => setConfirming(true)}>
        {pending ? "Purging..." : "Purge everything"}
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
          {"error" in result ? result.error : `Purge queued. It runs within ${result.queuedWithinSeconds} seconds.`}
        </span>
      )}
      {confirming && (
        <ConfirmDialog
          title="Purge the whole CDN cache?"
          message="Cloudflare drops every cached file, including addon files, build files and images. Each file then comes from your server again."
          confirmLabel="Purge"
          onConfirm={purge}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
