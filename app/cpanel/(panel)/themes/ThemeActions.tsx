"use client";

import { useState, useTransition } from "react";
import {
  DangerAdminButton,
  PrimaryAdminButton,
  SecondaryAdminButton,
} from "NextPress/cpanel-components/AdminButton";
import type { AddonListing } from "NextPress/addons/types";
import { activate, deleteTheme, install, reload } from "./actions";

// No Deactivate: a site always has one theme, and activating another is how the
// current one goes.
export default function ThemeActions({
  name,
  active,
  onDisk,
  offer,
}: {
  name: string;
  active: boolean;
  onDisk: boolean;
  offer: AddonListing["offer"];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();

  function run(action: (name: string) => Promise<{ ok: boolean; error?: string; message?: string }>) {
    setError(undefined);
    setMessage(undefined);
    startTransition(async () => {
      try {
        const result = await action(name);
        if (!result.ok) setError(result.error ?? "failed");
        else setMessage(result.message);
      } catch (error) {
        setError(error instanceof Error ? error.message : String(error));
      }
    });
  }

  function confirmDelete() {
    if (!window.confirm(`Delete ${name} and all its versions? This cannot be undone.`)) return;
    run(deleteTheme);
  }

  const label = (text: string) => (pending ? "Working..." : text);
  const offerLabel = active ? "Update to" : "Install";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {active && (
          <SecondaryAdminButton size="sm" disabled={pending} onClick={() => run(reload)}>
            {label("Reload")}
          </SecondaryAdminButton>
        )}
        {offer && (
          <PrimaryAdminButton size="sm" disabled={pending} onClick={() => run(install)}>
            {label(`${offerLabel} ${offer.version}`)}
          </PrimaryAdminButton>
        )}
        {!active && !offer && onDisk && (
          <PrimaryAdminButton size="sm" disabled={pending} onClick={() => run(activate)}>
            {label("Activate")}
          </PrimaryAdminButton>
        )}
        {!active && (
          <DangerAdminButton size="sm" disabled={pending} onClick={confirmDelete}>
            {label("Delete")}
          </DangerAdminButton>
        )}
      </div>

      {message && <p className="text-xs text-success-600 dark:text-success-400">{message}</p>}

      {error && (
        <p className="text-xs text-error-600 dark:text-error-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
