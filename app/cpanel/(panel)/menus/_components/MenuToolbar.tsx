"use client";

import {
  DangerAdminButton,
  PrimaryAdminButton,
  SecondaryAdminButton,
} from "NextPress/cpanel-components/AdminButton";
import { PRIMARY_MENU } from "NextPress/menus/menuNames";
import { FIELD } from "./shared";

export default function MenuToolbar({
  names,
  selected,
  newName,
  pending,
  onSelect,
  onNewNameChange,
  onCreate,
  onDelete,
  onSave,
}: {
  names: string[];
  selected: string;
  newName: string;
  pending: boolean;
  onSelect: (name: string) => void;
  onNewNameChange: (name: string) => void;
  onCreate: () => void;
  onDelete: () => void;
  onSave: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Menu to edit</span>
        <select
          value={selected}
          onChange={(event) => onSelect(event.target.value)}
          className={FIELD}
        >
          {names.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-400">New menu</span>
        <input
          value={newName}
          onChange={(event) => onNewNameChange(event.target.value)}
          className={FIELD}
        />
      </label>
      <SecondaryAdminButton onClick={onCreate} disabled={pending}>
        Create menu
      </SecondaryAdminButton>

      <div className="ml-auto flex gap-2">
        {selected !== PRIMARY_MENU && (
          <DangerAdminButton onClick={onDelete} disabled={pending}>
            Delete menu
          </DangerAdminButton>
        )}
        <PrimaryAdminButton onClick={onSave} disabled={pending}>
          Save menu
        </PrimaryAdminButton>
      </div>
    </div>
  );
}
