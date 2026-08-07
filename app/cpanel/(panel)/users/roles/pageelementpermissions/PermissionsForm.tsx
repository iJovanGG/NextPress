"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PrimaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import ConfirmDialog from "NextPress/cpanel-components/ConfirmDialog";
import type { ElementPermissionEntry } from "NextPress/authorization/elementPermissionEntries";
import BooleanControl from "NextPress/components/input-controls/components/BooleanControl";
import { savePageElementPermissions } from "./actions";

function toggleId(elementId: string): string {
  return `allow-${elementId}`;
}

function initialAllowed(entries: ElementPermissionEntry[]): Set<string> {
  return new Set(entries.filter((entry) => entry.allowed).map((entry) => entry.id));
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((id) => b.has(id));
}

// Keyed by role by the page, so a role change starts from that role's state.
export default function PermissionsForm({
  roles,
  selected,
  entries,
}: {
  roles: { name: string; label: string }[];
  selected: string;
  entries: ElementPermissionEntry[];
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(() => initialAllowed(entries));
  const [allowed, setAllowed] = useState(saved);
  const [pendingRole, setPendingRole] = useState<string>();
  const [message, setMessage] = useState<{ error?: string; text?: string }>({});
  const [saving, startSaving] = useTransition();

  const dirty = !sameSet(saved, allowed);

  function goTo(role: string) {
    router.push(`/cpanel/users/roles/pageelementpermissions?role=${encodeURIComponent(role)}`);
  }

  function changeRole(role: string) {
    if (dirty) setPendingRole(role);
    else goTo(role);
  }

  function toggle(id: string) {
    setAllowed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function save() {
    startSaving(async () => {
      const result = await savePageElementPermissions(selected, [...allowed]);
      if ("error" in result) {
        setMessage({ error: result.error });
        return;
      }
      setSaved(new Set(allowed));
      setMessage({ text: "Saved." });
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
        Role
        <select
          value={selected}
          onChange={(event) => changeRole(event.target.value)}
          className="rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700"
        >
          {roles.map((role) => (
            <option key={role.name} value={role.name}>
              {role.label}
            </option>
          ))}
        </select>
      </label>

      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 text-gray-500 dark:border-gray-800 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3 font-medium">Element</th>
              <th className="px-4 py-3 font-medium">Id</th>
              <th className="px-4 py-3 font-medium">Addon</th>
              <th className="px-4 py-3 font-medium">Allowed</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id} className="border-b border-gray-100 last:border-0 dark:border-gray-800">
                <td className="px-4 py-3 text-gray-800 dark:text-white/90">
                  <label htmlFor={toggleId(entry.id)}>{entry.label}</label>
                </td>
                <td className="px-4 py-3 text-gray-500 dark:text-gray-400">{entry.id}</td>
                <td className="px-4 py-3 text-gray-500 dark:text-gray-400">{entry.addon}</td>
                <td className="px-4 py-3">
                  <BooleanControl
                    type="boolean"
                    name={toggleId(entry.id)}
                    id={toggleId(entry.id)}
                    value={allowed.has(entry.id)}
                    onChange={() => toggle(entry.id)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-3">
        <PrimaryAdminButton type="button" disabled={saving || !dirty} onClick={save}>
          {saving ? "Saving..." : "Save"}
        </PrimaryAdminButton>
        {(message.error || message.text) && (
          <span
            className={
              message.error
                ? "text-sm text-error-600 dark:text-error-400"
                : "text-sm text-gray-500 dark:text-gray-400"
            }
          >
            {message.error ?? message.text}
          </span>
        )}
      </div>

      {pendingRole && (
        <ConfirmDialog
          title="Discard changes?"
          message="You changed toggles that are not saved. Changing the role discards them."
          confirmLabel="Discard"
          onConfirm={() => goTo(pendingRole)}
          onCancel={() => setPendingRole(undefined)}
        />
      )}
    </div>
  );
}
