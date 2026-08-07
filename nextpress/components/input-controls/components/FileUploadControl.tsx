"use client";

import type { ChangeEvent } from "react";
import FileIcon from "NextPress/components/FileIcon";
import { controlHook, type FileUploadControlConfig } from "../types";

const MAX_NAME_LENGTH = 40;

function shortName(name: string): string {
  return name.length > MAX_NAME_LENGTH ? `${name.slice(0, MAX_NAME_LENGTH)}...` : name;
}

export default function FileUploadControl({
  id,
  styleType,
  fileTypes,
  multiple,
  disabled,
  value,
  onChange,
}: FileUploadControlConfig) {
  const files = value ?? [];

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    // Cleared, so the same file can be picked again after a remove.
    event.target.value = "";
    if (picked.length === 0) return;

    onChange(multiple ? [...files, ...picked] : picked.slice(0, 1));
  }

  function remove(removed: File) {
    const rest = files.filter((file) => file !== removed);
    onChange(rest.length > 0 ? rest : undefined);
  }

  return (
    <div className={controlHook(styleType, "fileupload")}>
      <input
        type="file"
        id={id}
        accept={fileTypes.join(",")}
        multiple={multiple}
        disabled={disabled}
        onChange={pick}
        className="peer sr-only"
      />
      <label
        htmlFor={id}
        className="np-core-button__link np-core-button--outline np-core-button--md np-fileupload-button inline-flex items-center gap-2 cursor-pointer peer-focus-visible:ring-3 peer-focus-visible:ring-primary/30 peer-disabled:cursor-not-allowed peer-disabled:opacity-50"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="size-4 shrink-0"
        >
          <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        {multiple ? "Choose files" : "Choose file"}
      </label>
      {files.length > 0 && (
        <table className="np-file-list mt-2 max-w-full text-sm">
          <tbody>
            {files.map((file, index) => (
              <tr key={`${index}-${file.name}`}>
                <td className="py-1 pr-3">
                  <span className="flex items-center gap-2">
                    <FileIcon filename={file.name} className="size-6 shrink-0" />
                    <span title={file.name}>{shortName(file.name)}</span>
                  </span>
                </td>
                <td className="w-px whitespace-nowrap py-1 text-right">
                  <button
                    type="button"
                    onClick={() => remove(file)}
                    aria-label={`Remove ${file.name}`}
                    className="cursor-pointer text-error-600 hover:underline dark:text-error-400"
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
