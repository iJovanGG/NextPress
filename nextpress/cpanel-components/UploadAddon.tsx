"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AdminButton from "NextPress/cpanel-components/AdminButton";
import type { AddonType } from "NextPress/addons/types";

type Notice = { ok: boolean; text: string };

// The Upload button of the plugins and themes screens. The zip is sent as the
// body of one request: the server checks it, so the answer is its reason.
export default function UploadAddon({ type }: { type: AddonType }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [override, setOverride] = useState(false);
  const [notice, setNotice] = useState<Notice>();

  async function send(file: File) {
    setUploading(true);
    setNotice(undefined);

    try {
      const query = new URLSearchParams({ type, override: override ? "1" : "0" });
      const response = await fetch(`/cpanel/addons/upload?${query}`, {
        method: "POST",
        body: file,
      });
      const result = await response.json();

      if (result.ok) {
        const { nameLabel, version } = result.addon;
        setNotice({ ok: true, text: `Uploaded ${nameLabel} ${version}` });
        router.refresh();
      } else {
        setNotice({ ok: false, text: result.error });
      }
    } catch {
      setNotice({ ok: false, text: "The upload failed. Try again." });
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so the same file can be chosen again after a reject.
          event.target.value = "";
          if (file) void send(file);
        }}
      />
      <AdminButton variant="primary" disabled={uploading} onClick={() => input.current?.click()}>
        {uploading ? "Uploading..." : "Upload"}
      </AdminButton>

      <AdminButton
        variant="link"
        size="sm"
        aria-expanded={advancedOpen}
        onClick={() => setAdvancedOpen(!advancedOpen)}
      >
        Advanced options
      </AdminButton>

      {advancedOpen && (
        <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
          Override existing
          <button
            type="button"
            role="switch"
            aria-checked={override}
            onClick={() => setOverride(!override)}
            className={`relative h-5 w-9 rounded-full transition-colors ${
              override ? "bg-brand-500" : "bg-gray-200 dark:bg-white/10"
            }`}
          >
            <span
              className={`absolute top-0.5 size-4 rounded-full bg-white shadow-theme-sm transition-all ${
                override ? "left-4.5" : "left-0.5"
              }`}
            />
          </button>
        </label>
      )}

      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`max-w-xs text-right text-xs ${
            notice.ok ? "text-success-600 dark:text-success-500" : "text-error-600 dark:text-error-400"
          }`}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
}
