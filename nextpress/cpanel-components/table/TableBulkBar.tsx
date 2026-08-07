"use client";

import { inputClasses } from "NextPress/components/input-controls/types";
import { SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";

export default function TableBulkBar({
  count,
  labels,
  chosen,
  busy,
  onChoose,
  onExecute,
}: {
  count: number;
  labels: string[];
  chosen: string;
  busy: boolean;
  onChoose: (label: string) => void;
  onExecute: () => void;
}) {
  return (
    <div className="nextpress-table-bulk w-full max-w-[600px] space-y-2 text-sm">
      {count > 0 && <p className="text-gray-500 dark:text-gray-400">{count} selected</p>}
      <div className="flex items-center gap-3">
        <select
          aria-label="Bulk actions"
          value={chosen}
          disabled={busy}
          onChange={(event) => onChoose(event.target.value)}
          className={`${inputClasses("regular")} min-w-0 flex-1`}
        >
          <option value="">Bulk actions</option>
          {labels.map((label) => (
            <option key={label} value={label}>
              {label}
            </option>
          ))}
        </select>
        <SecondaryAdminButton className="shrink-0" disabled={busy || count === 0 || chosen === ""} onClick={onExecute}>
          Execute
        </SecondaryAdminButton>
      </div>
    </div>
  );
}
