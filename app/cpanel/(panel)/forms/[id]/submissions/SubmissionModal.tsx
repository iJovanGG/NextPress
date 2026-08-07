"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { PrimaryAdminButton, SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import type { FormSubmission } from "NextPress/db/queries/formSubmissions";
import type { FileLink } from "NextPress/forms/server/submissionFiles";
import type { StoredFormControlType, SubmissionField } from "NextPress/forms/shared/formTypes";
import SettingsDialog from "NextPress/page-builder/components/SettingsDialog";
import { LocalDateTime, SiteDate, SiteTime } from "NextPress/components/DateTimeElements";

function valueText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length > 0 ? value.join(", ") : "—";
  return String(value);
}

// The server turned the stored files of a file field into links.
function FileLinks({ links }: { links: FileLink[] }) {
  if (links.length === 0) return "—";
  return links.map((link, index) => (
    <span key={link.url}>
      {index > 0 && ", "}
      {/* No prefetch: each request to a private file route makes a new link to the file. */}
      <Link href={link.url} target="_blank" rel="noreferrer" prefetch={false} className="text-brand-500 hover:underline">
        {link.name}
      </Link>
    </span>
  ));
}

function isParsableDate(text: string): boolean {
  return !Number.isNaN(Date.parse(text));
}

// Undefined for a value that does not fit its type, so it shows as text.
function dateValue(value: unknown): ReactNode {
  if (typeof value !== "string" || !isParsableDate(`${value}T00:00:00Z`)) return undefined;
  return <SiteDate value={value} />;
}

function timeValue(value: unknown): ReactNode {
  if (typeof value !== "string" || !isParsableDate(`1970-01-01T${value}Z`)) return undefined;
  return <SiteTime value={value} />;
}

// A datetime value is a UTC instant.
function datetimeValue(value: unknown): ReactNode {
  if (typeof value !== "string" || !isParsableDate(value)) return undefined;
  return <LocalDateTime value={value} />;
}

function fileValue(value: unknown): ReactNode {
  if (!Array.isArray(value)) return undefined;
  return <FileLinks links={value as FileLink[]} />;
}

// The types that do not show as text. The type is the one the field had at send time.
const TYPED_VALUES: Partial<Record<StoredFormControlType, (value: unknown) => ReactNode>> = {
  date: dateValue,
  time: timeValue,
  datetime: datetimeValue,
  fileupload: fileValue,
};

function FieldValue({ field }: { field: SubmissionField }) {
  const typed = TYPED_VALUES[field.type]?.(field.value);
  return typed ?? valueText(field.value);
}

function Entry({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="font-medium text-gray-600 dark:text-gray-300">{label}</dt>
      <dd className="break-words whitespace-pre-wrap text-gray-800 dark:text-white/90">{children}</dd>
    </div>
  );
}

function SubmissionValues({ submission }: { submission: FormSubmission }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
      {submission.fields.map((field) => (
        <Entry key={field.name} label={field.label}>
          <FieldValue field={field} />
        </Entry>
      ))}
    </dl>
  );
}

export default function SubmissionModal({
  submission,
  formName,
  error,
  onAcknowledge,
  onClose,
}: {
  submission: FormSubmission;
  formName: string;
  error: string | undefined;
  onAcknowledge: () => void;
  onClose: () => void;
}) {
  return (
    <SettingsDialog title="Submission" onClose={onClose}>
      <div className="overflow-y-auto px-6 py-5">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 border-b border-gray-200 pb-4 text-sm dark:border-gray-800">
          <Entry label="Date">
            <LocalDateTime value={submission.createdAt} />
          </Entry>
          <Entry label="Form">{formName}</Entry>
          <Entry label="Submitted by">{submission.submittedBy ?? "—"}</Entry>
          {submission.userName && <Entry label="Signed-in user">{submission.userName}</Entry>}
        </dl>

        <div className="pt-4">
          <SubmissionValues submission={submission} />
        </div>
      </div>

      {error && <p className="px-6 pt-4 text-sm text-error-600 dark:text-error-400">{error}</p>}
      <div className="flex items-center justify-end gap-3 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
        {submission.readByDate ? (
          <p className="mr-auto text-sm text-gray-500 dark:text-gray-400">
            Acknowledged by {submission.readByName ?? "a deleted user"}, <LocalDateTime value={submission.readByDate} />
          </p>
        ) : (
          <PrimaryAdminButton onClick={onAcknowledge}>Acknowledge</PrimaryAdminButton>
        )}
        <SecondaryAdminButton onClick={onClose}>Close</SecondaryAdminButton>
      </div>
    </SettingsDialog>
  );
}
