"use client";

import { useState, useTransition } from "react";
import type { AddonListing } from "NextPress/addons/types";
import { activate, deactivate, deletePlugin, install, reloadPlugin } from "./actions";

// A plugin whose code is gone can only be deactivated, deleted or installed.
export default function PluginActions({
  name,
  status,
  kind,
  offer,
}: {
  name: string;
  status: "active" | "inactive";
  kind: AddonListing["kind"];
  offer: AddonListing["offer"];
}) {
  const missing = kind === "missing";
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();

  // A thrown action reaches the user as text: without this the transition just
  // stays pending and the button reads "Working..." forever.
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
    run(deletePlugin);
  }

  const active = status === "active";
  const offerLabel = active ? "Update to" : "Install";

  return (
    <div className="mt-3 flex items-center gap-2">
      {active && (
        <Button onClick={() => run(deactivate)} pending={pending}>
          Deactivate
        </Button>
      )}
      {/* Active only: reloading an inactive plugin would register it. */}
      {active && !missing && (
        <Button onClick={() => run(reloadPlugin)} pending={pending}>
          Reload
        </Button>
      )}
      {offer && (
        <Button onClick={() => run(install)} pending={pending} primary>
          {offerLabel} {offer.version}
        </Button>
      )}
      {!active && !missing && !offer && (
        <Button onClick={() => run(activate)} pending={pending} primary>
          Activate
        </Button>
      )}
      {!active && (
        <Button onClick={confirmDelete} pending={pending} danger>
          Delete
        </Button>
      )}

      {message && <p className="text-xs text-success-600 dark:text-success-400">{message}</p>}

      {error && (
        <p className="text-xs text-error-600 dark:text-error-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Button({
  onClick,
  pending,
  primary,
  danger,
  children,
}: {
  onClick: () => void;
  pending: boolean;
  primary?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  const tone = primary
    ? "bg-brand-500 text-white hover:bg-brand-500"
    : danger
      ? "bg-error-600 text-white hover:bg-error-500"
      : "bg-gray-200 text-gray-900 hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className={`rounded px-3 py-1 text-xs ${tone} disabled:opacity-50`}
    >
      {pending ? "Working..." : children}
    </button>
  );
}
