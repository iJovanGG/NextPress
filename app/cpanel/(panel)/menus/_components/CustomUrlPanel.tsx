"use client";

import { useState } from "react";
import { SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { customUrlError } from "NextPress/menus/customUrl";
import { FIELD } from "./shared";

export default function CustomUrlPanel({
  onAdd,
}: {
  onAdd: (label: string, url: string, openInNewTab: boolean) => void;
}) {
  // Starts closed, as every source group except the core pages does.
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [openInNewTab, setOpenInNewTab] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function add() {
    const urlError = customUrlError(url);
    if (urlError) {
      setError(urlError);
      return;
    }

    onAdd(label.trim(), url.trim(), openInNewTab);
    setLabel("");
    setUrl("");
    setOpenInNewTab(false);
    setError(null);
  }

  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <h2 className="text-sm font-medium text-gray-800 dark:text-white/90">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex w-full items-center justify-between px-4 py-3 text-left ${
            open ? "border-b border-gray-100 dark:border-gray-800" : ""
          }`}
        >
          Custom URL
          <span aria-hidden className="text-gray-400">
            {open ? "▾" : "▸"}
          </span>
        </button>
      </h2>
      {open && (
        <div className="flex flex-col gap-2 px-3 py-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium">Label</span>
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium">URL</span>
            <input
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setError(null);
              }}
              placeholder="https://"
              className={FIELD}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={openInNewTab}
              onChange={(event) => setOpenInNewTab(event.target.checked)}
            />
            Open in new tab
          </label>
          {error && <p className="text-xs text-error-600">{error}</p>}
          <div>
            <SecondaryAdminButton
              size="sm"
              onClick={add}
              disabled={label.trim() === "" || url.trim() === ""}
            >
              Add to menu
            </SecondaryAdminButton>
          </div>
        </div>
      )}
    </section>
  );
}
